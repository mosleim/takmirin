package members

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/jpeg"
	"io"
	"net/http"
	"slices"
	"strings"

	"github.com/disintegration/imaging"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	openapi_types "github.com/oapi-codegen/runtime/types"
	_ "golang.org/x/image/webp" // dekoder WebP untuk foto

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/files"
	"github.com/takmirin/api/internal/modules/members/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

const (
	maxPhotoBytes  = 2 << 20
	maxPhotoPixels = 4096
	photoMaxSide   = 512
)

// Service aturan bisnis anggota.
type Service struct{ d *app.Deps }

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d} }

func (s *Service) repo() repository { return repository{s.d.Q} }

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

var sortAllowlist = []string{"full_name", "-full_name", "created_at", "-created_at"}

// positionsOf mengambil jabatan aktif untuk sekumpulan anggota.
func positionsOf(ctx context.Context, repo repository, orgID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID][]api.MemberPositionBrief, error) {
	out := map[uuid.UUID][]api.MemberPositionBrief{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := repo.ListMemberPositions(ctx, db.ListMemberPositionsParams{OrgID: orgID, MemberIds: ids})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		out[*r.MemberID] = append(out[*r.MemberID], api.MemberPositionBrief{PositionId: r.PositionID, Title: r.Title})
	}
	return out, nil
}

// List daftar anggota. Untuk role anggota pencarian hanya pada nama dan filter gender diabaikan,
// agar kolom sensitif tidak bocor lewat oracle pencarian/filter.
func (s *Service) List(ctx context.Context, c pauth.Claims, p api.ListMembersParams, page, limit int) ([]db.Member, map[uuid.UUID][]api.MemberPositionBrief, int64, error) {
	sort := ""
	if p.Sort != nil {
		if !slices.Contains(sortAllowlist, *p.Sort) {
			return nil, nil, 0, httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan full_name atau created_at"})
		}
		sort = *p.Sort
	}
	var q, status, gender *string
	if p.Q != nil && strings.TrimSpace(*p.Q) != "" {
		e := escapeLike(strings.TrimSpace(*p.Q))
		q = &e
	}
	if p.Status != nil {
		v := string(*p.Status)
		status = &v
	}
	if p.Gender != nil {
		v := string(*p.Gender)
		gender = &v
	}
	include := !restricted(c)
	if !include {
		status, gender = nil, nil
	}
	repo := s.repo()
	total, err := repo.CountMembers(ctx, db.CountMembersParams{OrgID: c.OrgID, Status: status, Gender: gender, Q: q, IncludeContact: include})
	if err != nil {
		return nil, nil, 0, err
	}
	rows, err := repo.ListMembers(ctx, db.ListMembersParams{OrgID: c.OrgID, Status: status, Gender: gender, Q: q, IncludeContact: include,
		Sort: sort, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, nil, 0, err
	}
	ids := make([]uuid.UUID, len(rows))
	for i, m := range rows {
		ids[i] = m.ID
	}
	pos, err := positionsOf(ctx, repo, c.OrgID, ids)
	return rows, pos, total, err
}

// Get satu anggota beserta jabatan aktif.
func (s *Service) Get(ctx context.Context, orgID, id uuid.UUID) (db.Member, []api.MemberPositionBrief, error) {
	repo := s.repo()
	m, err := repo.GetMember(ctx, db.GetMemberParams{OrgID: orgID, ID: id})
	if err != nil {
		return db.Member{}, nil, err
	}
	pos, err := positionsOf(ctx, repo, orgID, []uuid.UUID{id})
	return m, pos[id], err
}

func nilIfEmpty(s *string) *string {
	if s == nil {
		return nil
	}
	v := strings.TrimSpace(*s)
	if v == "" {
		return nil
	}
	return &v
}

func str(s *string) string {
	if s == nil {
		return ""
	}
	return strings.TrimSpace(*s)
}

func pgDateOf(d *openapi_types.Date) pgtype.Date {
	if d == nil {
		return pgtype.Date{}
	}
	return pgtype.Date{Time: d.Time, Valid: true}
}

func memberView(m db.Member) map[string]any {
	return map[string]any{"member_no": m.MemberNo, "full_name": m.FullName, "gender": m.Gender, "status": m.Status,
		"join_date": dateString(m.JoinDate), "photo_file_id": m.PhotoFileID}
}

// sensitiveChanges daftar nama kolom kontak/pribadi yang berubah (nilainya tidak dicatat di audit).
func sensitiveChanges(a, b db.Member) []string {
	var out []string
	if !a.BirthDate.Time.Equal(b.BirthDate.Time) || a.BirthDate.Valid != b.BirthDate.Valid {
		out = append(out, "birth_date")
	}
	if a.Phone != b.Phone {
		out = append(out, "phone")
	}
	if a.Email != b.Email {
		out = append(out, "email")
	}
	if a.Address != b.Address {
		out = append(out, "address")
	}
	if a.Notes != b.Notes {
		out = append(out, "notes")
	}
	return out
}

// Create membuat anggota (no_anggota kosong dianggap tidak ada; duplikat -> 409).
func (s *Service) Create(ctx context.Context, c pauth.Claims, req api.CreateMemberRequest) (db.Member, error) {
	p := db.CreateMemberParams{OrgID: c.OrgID, MemberNo: nilIfEmpty(req.MemberNo), FullName: strings.TrimSpace(req.FullName),
		BirthDate: pgDateOf(req.BirthDate), JoinDate: pgDateOf(req.JoinDate), Phone: str(req.Phone), Address: str(req.Address),
		Notes: str(req.Notes), Status: "active"}
	if req.Email != nil {
		p.Email = strings.TrimSpace(string(*req.Email))
	}
	if req.Gender != nil {
		g := string(*req.Gender)
		p.Gender = &g
	}
	if req.Status != nil {
		p.Status = string(*req.Status)
	}
	var out db.Member
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		var err error
		out, err = repository{q}.CreateMember(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "member", EntityID: out.ID,
			Summary: "Membuat anggota " + out.FullName, Changes: memberView(out)})
	})
	return out, err
}

// Update mengubah anggota. keys = kunci yang hadir di body: hadir dengan null mengosongkan field nullable.
func (s *Service) Update(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateMemberRequest, keys map[string]json.RawMessage) (db.Member, []api.MemberPositionBrief, error) {
	has := func(k string) bool { _, ok := keys[k]; return ok }
	var out db.Member
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.LockMember(ctx, db.LockMemberParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		p := db.UpdateMemberParams{OrgID: c.OrgID, ID: id, MemberNo: old.MemberNo, FullName: old.FullName, Gender: old.Gender,
			BirthDate: old.BirthDate, Phone: old.Phone, Email: old.Email, Address: old.Address, JoinDate: old.JoinDate,
			Status: old.Status, Notes: old.Notes}
		if req.FullName != nil {
			p.FullName = strings.TrimSpace(*req.FullName)
		}
		if has("member_no") {
			p.MemberNo = nilIfEmpty(req.MemberNo)
		}
		if has("gender") {
			p.Gender = nil
			if req.Gender != nil {
				g := string(*req.Gender)
				p.Gender = &g
			}
		}
		if has("birth_date") {
			p.BirthDate = pgDateOf(req.BirthDate)
		}
		if has("phone") {
			p.Phone = str(req.Phone)
		}
		if has("email") {
			p.Email = ""
			if req.Email != nil {
				p.Email = strings.TrimSpace(string(*req.Email))
			}
		}
		if has("address") {
			p.Address = str(req.Address)
		}
		if has("join_date") {
			p.JoinDate = pgDateOf(req.JoinDate)
		}
		if req.Status != nil {
			p.Status = string(*req.Status)
		}
		if has("notes") {
			p.Notes = str(req.Notes)
		}
		out, err = repo.UpdateMember(ctx, p)
		if err != nil {
			return err
		}
		changes := audit.Diff(memberView(old), memberView(out))
		if sc := sensitiveChanges(old, out); len(sc) > 0 {
			if changes == nil {
				changes = map[string]any{}
			}
			changes["sensitive_fields_changed"] = sc
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "member", EntityID: id,
			Summary: "Mengubah anggota " + out.FullName, Changes: changes})
	})
	if err != nil {
		return db.Member{}, nil, err
	}
	pos, err := positionsOf(ctx, s.repo(), c.OrgID, []uuid.UUID{id})
	return out, pos[id], err
}

// Delete soft delete; 409 bila masih menjabat atau terhubung ke user aktif.
func (s *Service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.LockMember(ctx, db.LockMemberParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		n, err := repo.CountMemberActiveAssignments(ctx, db.CountMemberActiveAssignmentsParams{OrgID: c.OrgID, MemberID: &id})
		if err != nil {
			return err
		}
		if n > 0 {
			return httpx.Conflict("Anggota masih memegang jabatan aktif; akhiri penetapan jabatannya terlebih dahulu")
		}
		u, err := repo.CountMemberActiveUsers(ctx, db.CountMemberActiveUsersParams{OrgID: c.OrgID, MemberID: &id})
		if err != nil {
			return err
		}
		if u > 0 {
			return httpx.Conflict("Anggota terhubung ke akun pengguna aktif")
		}
		if _, err := repo.SoftDeleteMember(ctx, db.SoftDeleteMemberParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "member", EntityID: id, Summary: "Menghapus anggota " + old.FullName})
	})
}

// UploadPhoto memvalidasi (png/jpg/webp, maks 2 MB), mengecilkan ke maks 512 px, meng-encode ulang sebagai JPEG q85
// (membuang EXIF), menyimpannya, dan mengganti foto lama.
func (s *Service) UploadPhoto(ctx context.Context, c pauth.Claims, id uuid.UUID, in io.Reader) (db.Member, []api.MemberPositionBrief, error) {
	if _, err := s.repo().GetMember(ctx, db.GetMemberParams{OrgID: c.OrgID, ID: id}); err != nil {
		return db.Member{}, nil, err
	}
	data, err := io.ReadAll(io.LimitReader(in, maxPhotoBytes+1))
	if err != nil {
		return db.Member{}, nil, err
	}
	if len(data) > maxPhotoBytes {
		return db.Member{}, nil, httpx.FileTooLarge("Ukuran foto maksimal 2 MB")
	}
	if len(data) == 0 {
		return db.Member{}, nil, httpx.Validation("Berkas kosong", httpx.FieldError{Field: "file", Message: "Berkas kosong"})
	}
	head := data
	if len(head) > 512 {
		head = head[:512]
	}
	ct := http.DetectContentType(head)
	if ct != "image/png" && ct != "image/jpeg" && ct != "image/webp" {
		return db.Member{}, nil, httpx.UnsupportedMedia("Tipe berkas tidak didukung: " + ct)
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return db.Member{}, nil, httpx.UnsupportedMedia("Gambar tidak dapat dibaca")
	}
	if cfg.Width > maxPhotoPixels || cfg.Height > maxPhotoPixels {
		return db.Member{}, nil, httpx.Validation("Dimensi gambar terlalu besar", httpx.FieldError{Field: "file", Message: "Maksimal 4096x4096 piksel"})
	}
	img, err := imaging.Decode(bytes.NewReader(data), imaging.AutoOrientation(true))
	if err != nil {
		return db.Member{}, nil, httpx.UnsupportedMedia("Gambar tidak dapat dibaca")
	}
	if b := img.Bounds(); b.Dx() > photoMaxSide || b.Dy() > photoMaxSide {
		img = imaging.Fit(img, photoMaxSide, photoMaxSide, imaging.Lanczos)
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85}); err != nil {
		return db.Member{}, nil, err
	}

	var out db.Member
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.LockMember(ctx, db.LockMemberParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		f, err := files.NewService(s.d).Save(ctx, tx, q, files.SaveInput{OrgID: c.OrgID, CreatedBy: &c.UserID, Purpose: "member_photo",
			Name: "foto-" + id.String() + ".jpg", Mime: "image/jpeg", Data: buf.Bytes()})
		if err != nil {
			return err
		}
		out, err = repo.SetMemberPhoto(ctx, db.SetMemberPhotoParams{OrgID: c.OrgID, ID: id, PhotoFileID: &f.ID})
		if err != nil {
			return err
		}
		if old.PhotoFileID != nil {
			if _, err := repo.SoftDeleteFile(ctx, db.SoftDeleteFileParams{OrgID: c.OrgID, ID: *old.PhotoFileID}); err != nil {
				return err
			}
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "member", EntityID: id,
			Summary: "Mengganti foto anggota " + out.FullName, Changes: map[string]any{"photo_file_id": map[string]any{"from": old.PhotoFileID, "to": f.ID}}})
	})
	if err != nil {
		return db.Member{}, nil, err
	}
	pos, err := positionsOf(ctx, s.repo(), c.OrgID, []uuid.UUID{id})
	return out, pos[id], err
}
