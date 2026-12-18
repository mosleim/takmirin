package kajian

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/disintegration/imaging"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/files"
	"github.com/takmirin/api/internal/modules/kajian/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

const (
	maxPosterBytes   = 3 << 20
	maxPosterSide    = 1280
	maxPosterPixels  = 4096
	maxMaterialBytes = 20 << 20
	maxMaterials     = 20
	publicDoneLimit  = 20
	mimePNG          = "image/png"
	mimeJPEG         = "image/jpeg"
	mimeWebP         = "image/webp"
	mimePDF          = "application/pdf"
	mimePPTX         = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
)

var sortAllowlist = map[string]bool{"": true, "starts_at": true, "-starts_at": true, "title": true, "-title": true}

// Service aturan bisnis kajian.
type Service struct {
	d     *app.Deps
	files *files.Service
	// Now sumber waktu (default time.Now); tes dapat menyuntikkan jam palsu.
	Now func() time.Time
}

// NewService membuat Service.
func NewService(d *app.Deps) *Service {
	return &Service{d: d, files: files.NewService(d), Now: time.Now}
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func ptrNonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func posterURL(id *uuid.UUID) *string {
	if id == nil {
		return nil
	}
	u := "/api/v1/public/files/" + id.String()
	return &u
}

func toKajian(k db.MasjidKajian, mats []api.KajianMaterial) api.Kajian {
	var cnt *int
	if k.AttendanceCount != nil {
		v := int(*k.AttendanceCount)
		cnt = &v
	}
	if mats == nil {
		mats = []api.KajianMaterial{}
	}
	return api.Kajian{AttendanceCount: cnt, AttendanceNotes: k.AttendanceNotes, Category: ptrNonEmpty(k.Category), CreatedAt: k.CreatedAt,
		Description: ptrNonEmpty(k.Description), EndsAt: k.EndsAt, Id: k.ID, Location: ptrNonEmpty(k.Location), Materials: mats,
		PosterUrl: posterURL(k.PosterFileID), SpeakerMemberId: k.SpeakerMemberID, SpeakerName: k.SpeakerName, StartsAt: k.StartsAt,
		Status: api.KajianStatus(k.Status), Title: k.Title, UpdatedAt: k.UpdatedAt}
}

func auditView(k api.Kajian) map[string]any {
	return map[string]any{"title": k.Title, "speaker_name": k.SpeakerName, "speaker_member_id": k.SpeakerMemberId, "category": k.Category,
		"starts_at": k.StartsAt, "ends_at": k.EndsAt, "location": k.Location, "description": k.Description, "status": k.Status,
		"attendance_count": k.AttendanceCount, "poster_url": k.PosterUrl}
}

// materials memuat materi untuk beberapa kajian sekaligus.
func (s *Service) materials(ctx context.Context, q *db.Queries, orgID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID][]api.KajianMaterial, error) {
	out := map[uuid.UUID][]api.KajianMaterial{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := q.ListKajianMaterials(ctx, db.ListKajianMaterialsParams{OrgID: orgID, KajianIds: ids})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		out[r.KajianID] = append(out[r.KajianID], api.KajianMaterial{FileId: r.FileID, Title: r.Title, Url: "/api/v1/files/" + r.FileID.String()})
	}
	return out, nil
}

func (s *Service) view(ctx context.Context, q *db.Queries, orgID, id uuid.UUID) (api.Kajian, error) {
	k, err := q.GetKajian(ctx, db.GetKajianParams{OrgID: orgID, ID: id})
	if err != nil {
		return api.Kajian{}, err
	}
	m, err := s.materials(ctx, q, orgID, []uuid.UUID{id})
	if err != nil {
		return api.Kajian{}, err
	}
	return toKajian(k, m[id]), nil
}

func (s *Service) validateSpeaker(ctx context.Context, q *db.Queries, orgID uuid.UUID, id *uuid.UUID) error {
	if id == nil {
		return nil
	}
	if _, err := q.GetActiveMemberName(ctx, db.GetActiveMemberNameParams{OrgID: orgID, ID: *id}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return httpx.Validation("Pembicara tidak valid", httpx.FieldError{Field: "speaker_member_id", Message: "Anggota tidak ditemukan atau tidak aktif"})
		}
		return err
	}
	return nil
}

func validateEnds(startsAt time.Time, endsAt *time.Time) error {
	if endsAt != nil && endsAt.Before(startsAt) {
		return httpx.Validation("Rentang waktu tidak valid", httpx.FieldError{Field: "ends_at", Message: "Tidak boleh sebelum starts_at"})
	}
	return nil
}

func requiredText(v, field string) (string, error) {
	t := strings.TrimSpace(v)
	if t == "" {
		return "", httpx.Validation("Wajib diisi", httpx.FieldError{Field: field, Message: "Wajib diisi"})
	}
	return t, nil
}

// Create membuat kajian.
func (s *Service) Create(ctx context.Context, c pauth.Claims, req api.CreateKajianRequest) (api.Kajian, error) {
	title, err := requiredText(req.Title, "title")
	if err != nil {
		return api.Kajian{}, err
	}
	speaker, err := requiredText(req.SpeakerName, "speaker_name")
	if err != nil {
		return api.Kajian{}, err
	}
	if err := validateEnds(req.StartsAt, req.EndsAt); err != nil {
		return api.Kajian{}, err
	}
	status := string(api.Scheduled)
	if req.Status != nil {
		status = string(*req.Status)
	}
	var out api.Kajian
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		if err := s.validateSpeaker(ctx, q, c.OrgID, req.SpeakerMemberId); err != nil {
			return err
		}
		row, err := q.CreateKajian(ctx, db.CreateKajianParams{OrgID: c.OrgID, Title: title, SpeakerName: speaker, SpeakerMemberID: req.SpeakerMemberId,
			Category: strings.TrimSpace(deref(req.Category)), StartsAt: req.StartsAt, EndsAt: req.EndsAt, Location: strings.TrimSpace(deref(req.Location)),
			Description: strings.TrimSpace(deref(req.Description)), Status: status})
		if err != nil {
			return err
		}
		out = toKajian(row, nil)
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "kajian", EntityID: row.ID, Summary: "Membuat kajian " + row.Title, Changes: auditView(out)})
	})
	return out, err
}

// Get satu kajian dengan materinya.
func (s *Service) Get(ctx context.Context, orgID, id uuid.UUID) (api.Kajian, error) {
	return s.view(ctx, s.d.Q, orgID, id)
}

// Update mengubah kajian (field nil = tidak diubah).
func (s *Service) Update(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateKajianRequest) (api.Kajian, error) {
	var out api.Kajian
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetKajianForUpdate(ctx, db.GetKajianForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		before, err := s.view(ctx, q, c.OrgID, id)
		if err != nil {
			return err
		}
		p := db.UpdateKajianParams{OrgID: c.OrgID, ID: id, SpeakerMemberID: req.SpeakerMemberId, StartsAt: req.StartsAt, EndsAt: req.EndsAt}
		trim := func(v *string, field string, required bool) (*string, error) {
			if v == nil {
				return nil, nil
			}
			t := strings.TrimSpace(*v)
			if required && t == "" {
				return nil, httpx.Validation("Wajib diisi", httpx.FieldError{Field: field, Message: "Tidak boleh kosong"})
			}
			return &t, nil
		}
		if p.Title, err = trim(req.Title, "title", true); err != nil {
			return err
		}
		if p.SpeakerName, err = trim(req.SpeakerName, "speaker_name", true); err != nil {
			return err
		}
		p.Category, _ = trim(req.Category, "category", false)
		p.Location, _ = trim(req.Location, "location", false)
		p.Description, _ = trim(req.Description, "description", false)
		if req.Status != nil {
			st := string(*req.Status)
			p.Status = &st
		}
		startsAt := cur.StartsAt
		if req.StartsAt != nil {
			startsAt = *req.StartsAt
		}
		endsAt := cur.EndsAt
		if req.EndsAt != nil {
			endsAt = req.EndsAt
		}
		if err := validateEnds(startsAt, endsAt); err != nil {
			return err
		}
		if err := s.validateSpeaker(ctx, q, c.OrgID, req.SpeakerMemberId); err != nil {
			return err
		}
		if _, err := q.UpdateKajian(ctx, p); err != nil {
			return err
		}
		if out, err = s.view(ctx, q, c.OrgID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "kajian", EntityID: id, Summary: "Mengubah kajian " + out.Title,
			Changes: audit.Diff(auditView(before), auditView(out))})
	})
	return out, err
}

// Delete hapus (soft) kajian.
func (s *Service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetKajian(ctx, db.GetKajianParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if _, err := q.SoftDeleteKajian(ctx, db.SoftDeleteKajianParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "kajian", EntityID: id, Summary: "Menghapus kajian " + cur.Title})
	})
}

// List kajian dengan filter tanggal (zona org), status, dan pencarian.
func (s *Service) List(ctx context.Context, orgID uuid.UUID, p api.ListKajianParams, page, limit int) ([]api.Kajian, int64, error) {
	sortKey := deref(p.Sort)
	if !sortAllowlist[sortKey] {
		return nil, 0, httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan starts_at atau title"})
	}
	loc := orgLoc(ctx, s.d.Q, orgID)
	var from, to *time.Time
	if p.From != nil {
		t := time.Date(p.From.Year(), p.From.Month(), p.From.Day(), 0, 0, 0, 0, loc)
		from = &t
	}
	if p.To != nil {
		t := time.Date(p.To.Year(), p.To.Month(), p.To.Day()+1, 0, 0, 0, 0, loc)
		to = &t
	}
	if from != nil && to != nil && !to.After(*from) {
		return nil, 0, httpx.Validation("Rentang tanggal tidak valid", httpx.FieldError{Field: "to", Message: "to tidak boleh sebelum from"})
	}
	var status *string
	if p.Status != nil {
		st := string(*p.Status)
		status = &st
	}
	var q *string
	if p.Q != nil && strings.TrimSpace(*p.Q) != "" {
		e := escapeLike(strings.TrimSpace(*p.Q))
		q = &e
	}
	total, err := s.d.Q.CountKajian(ctx, db.CountKajianParams{OrgID: orgID, FromTs: from, ToTs: to, Status: status, Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListKajian(ctx, db.ListKajianParams{OrgID: orgID, FromTs: from, ToTs: to, Status: status, Q: q, Sort: sortKey,
		RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, 0, err
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	mats, err := s.materials(ctx, s.d.Q, orgID, ids)
	if err != nil {
		return nil, 0, err
	}
	out := make([]api.Kajian, len(rows))
	for i, r := range rows {
		out[i] = toKajian(r, mats[r.ID])
	}
	return out, total, nil
}

func orgLoc(ctx context.Context, q *db.Queries, orgID uuid.UUID) *time.Location {
	tz, err := q.GetOrgTimezone(ctx, orgID)
	if err != nil {
		tz = "Asia/Jakarta"
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		loc, _ = time.LoadLocation("Asia/Jakarta")
	}
	return loc
}

// SetAttendance mencatat kehadiran dan menandai kajian selesai; hanya bila acara sudah dimulai.
func (s *Service) SetAttendance(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.SetKajianAttendanceRequest) (api.Kajian, error) {
	if req.AttendanceCount < 0 {
		return api.Kajian{}, httpx.Validation("Jumlah hadir tidak valid", httpx.FieldError{Field: "attendance_count", Message: "Tidak boleh negatif"})
	}
	var out api.Kajian
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetKajianForUpdate(ctx, db.GetKajianForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if cur.Status == string(api.Cancelled) {
			return httpx.InvalidState("Kajian dibatalkan; kehadiran tidak dapat dicatat")
		}
		if cur.StartsAt.After(s.Now()) {
			return httpx.InvalidState("Kehadiran baru dapat dicatat setelah kajian dimulai")
		}
		var notes *string
		if req.AttendanceNotes != nil {
			notes = ptrNonEmpty(strings.TrimSpace(*req.AttendanceNotes))
		}
		if _, err := q.SetKajianAttendance(ctx, db.SetKajianAttendanceParams{OrgID: c.OrgID, ID: id, AttendanceCount: ptrInt32(req.AttendanceCount), AttendanceNotes: notes}); err != nil {
			return err
		}
		if out, err = s.view(ctx, q, c.OrgID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "kajian", EntityID: id, Summary: "Mencatat kehadiran kajian " + out.Title,
			Changes: map[string]any{"attendance_count": req.AttendanceCount, "status": out.Status}})
	})
	return out, err
}

func ptrInt32(v int) *int32 {
	x := int32(v)
	return &x
}

// UploadPoster mengganti poster (gambar <= 3 MB, diperkecil maks 1280 px, publik).
func (s *Service) UploadPoster(ctx context.Context, c pauth.Claims, id uuid.UUID, filename string, r io.Reader) (api.Kajian, error) {
	data, err := io.ReadAll(io.LimitReader(r, maxPosterBytes+1))
	if err != nil {
		return api.Kajian{}, err
	}
	if len(data) > maxPosterBytes {
		return api.Kajian{}, httpx.FileTooLarge("Ukuran poster maksimal 3 MB")
	}
	if len(data) == 0 {
		return api.Kajian{}, httpx.Validation("Berkas kosong", httpx.FieldError{Field: "file", Message: "Berkas kosong"})
	}
	if mime := detect(data); !slices.Contains([]string{mimePNG, mimeJPEG, mimeWebP}, mime) {
		return api.Kajian{}, httpx.UnsupportedMedia("Tipe berkas tidak didukung: " + mime)
	}
	data, mime, err := normalizePoster(data)
	if err != nil {
		return api.Kajian{}, err
	}
	var out api.Kajian
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetKajianForUpdate(ctx, db.GetKajianForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		f, err := s.files.Save(ctx, tx, q, files.SaveInput{OrgID: c.OrgID, CreatedBy: &c.UserID, Purpose: "poster", Name: safeName(filename, "poster"), Mime: mime, Data: data, IsPublic: true})
		if err != nil {
			return err
		}
		if _, err := q.SetKajianPoster(ctx, db.SetKajianPosterParams{OrgID: c.OrgID, ID: id, PosterFileID: &f.ID}); err != nil {
			return err
		}
		if cur.PosterFileID != nil {
			if _, err := q.SoftDeleteFile(ctx, db.SoftDeleteFileParams{OrgID: c.OrgID, ID: *cur.PosterFileID}); err != nil {
				return err
			}
		}
		if out, err = s.view(ctx, q, c.OrgID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "kajian", EntityID: id, Summary: "Mengunggah poster kajian " + out.Title,
			Changes: map[string]any{"poster_file_id": f.ID}})
	})
	return out, err
}

// normalizePoster membatasi dimensi (maks 1280 px sisi terpanjang) dan meng-encode ulang (membuang metadata EXIF).
// WebP dikonversi ke PNG.
func normalizePoster(data []byte) ([]byte, string, error) {
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, "", httpx.UnsupportedMedia("Gambar tidak dapat dibaca")
	}
	if cfg.Width > maxPosterPixels || cfg.Height > maxPosterPixels {
		return nil, "", httpx.Validation("Dimensi gambar terlalu besar", httpx.FieldError{Field: "file", Message: "Maksimal 4096x4096 piksel"})
	}
	img, err := imaging.Decode(bytes.NewReader(data), imaging.AutoOrientation(true))
	if err != nil {
		return nil, "", httpx.UnsupportedMedia("Gambar tidak dapat dibaca")
	}
	if b := img.Bounds(); b.Dx() > maxPosterSide || b.Dy() > maxPosterSide {
		img = imaging.Fit(img, maxPosterSide, maxPosterSide, imaging.Lanczos)
	}
	var buf bytes.Buffer
	if format == "jpeg" {
		err = jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85})
		return buf.Bytes(), mimeJPEG, err
	}
	err = png.Encode(&buf, img)
	return buf.Bytes(), mimePNG, err
}

func detect(data []byte) string {
	head := data
	if len(head) > 512 {
		head = head[:512]
	}
	ct := http.DetectContentType(head)
	if i := strings.IndexByte(ct, ';'); i >= 0 {
		ct = ct[:i]
	}
	return ct
}

// detectMaterial: pdf/jpg/png dari isi; pptx dikenali sebagai zip yang memuat [Content_Types].xml dan ppt/presentation.xml.
func detectMaterial(data []byte) (string, bool) {
	switch ct := detect(data); ct {
	case mimePDF, mimePNG, mimeJPEG:
		return ct, true
	case "application/zip":
		zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			return ct, false
		}
		var hasTypes, hasPres bool
		for _, f := range zr.File {
			switch f.Name {
			case "[Content_Types].xml":
				hasTypes = true
			case "ppt/presentation.xml":
				hasPres = true
			}
		}
		if hasTypes && hasPres {
			return mimePPTX, true
		}
		return ct, false
	default:
		return ct, false
	}
}

func safeName(n, def string) string {
	n = strings.TrimSpace(strings.NewReplacer("\\", "/").Replace(n))
	if i := strings.LastIndex(n, "/"); i >= 0 {
		n = n[i+1:]
	}
	n = strings.Map(func(r rune) rune {
		if r < 0x20 || strings.ContainsRune(`"<>:|?*`, r) {
			return -1
		}
		return r
	}, n)
	if r := []rune(strings.Trim(n, " .")); len(r) > 0 {
		if len(r) > 150 {
			r = r[:150]
		}
		return string(r)
	}
	return def
}

// AddMaterial menambah materi (pdf/jpg/png/pptx <= 20 MB, maks 20 per kajian; tidak publik).
func (s *Service) AddMaterial(ctx context.Context, c pauth.Claims, id uuid.UUID, title, filename string, r io.Reader) (api.Kajian, error) {
	title, err := requiredText(title, "title")
	if err != nil {
		return api.Kajian{}, err
	}
	data, err := io.ReadAll(io.LimitReader(r, maxMaterialBytes+1))
	if err != nil {
		return api.Kajian{}, err
	}
	if len(data) > maxMaterialBytes {
		return api.Kajian{}, httpx.FileTooLarge("Ukuran materi maksimal 20 MB")
	}
	if len(data) == 0 {
		return api.Kajian{}, httpx.Validation("Berkas kosong", httpx.FieldError{Field: "file", Message: "Berkas kosong"})
	}
	mime, ok := detectMaterial(data)
	if !ok {
		return api.Kajian{}, httpx.UnsupportedMedia("Tipe berkas tidak didukung: " + mime)
	}
	var out api.Kajian
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetKajianForUpdate(ctx, db.GetKajianForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		n, err := q.CountKajianMaterials(ctx, db.CountKajianMaterialsParams{OrgID: c.OrgID, KajianID: id})
		if err != nil {
			return err
		}
		if n >= maxMaterials {
			return httpx.Validation("Materi terlalu banyak", httpx.FieldError{Field: "file", Message: fmt.Sprintf("Maksimal %d materi per kajian", maxMaterials)})
		}
		f, err := s.files.Save(ctx, tx, q, files.SaveInput{OrgID: c.OrgID, CreatedBy: &c.UserID, Purpose: "kajian_material", Name: safeName(filename, "materi"), Mime: mime, Data: data})
		if err != nil {
			return err
		}
		if err := q.AddKajianMaterial(ctx, db.AddKajianMaterialParams{KajianID: id, FileID: f.ID, Title: title, OrgID: c.OrgID}); err != nil {
			return err
		}
		if out, err = s.view(ctx, q, c.OrgID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "kajian", EntityID: cur.ID, Summary: "Menambah materi kajian " + out.Title,
			Changes: map[string]any{"material_file_id": f.ID, "material_title": title}})
	})
	return out, err
}

// RemoveMaterial menghapus materi (berkas di-soft delete).
func (s *Service) RemoveMaterial(ctx context.Context, c pauth.Claims, id, fileID uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		k, err := q.GetKajian(ctx, db.GetKajianParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		n, err := q.RemoveKajianMaterial(ctx, db.RemoveKajianMaterialParams{OrgID: c.OrgID, KajianID: id, FileID: fileID})
		if err != nil {
			return err
		}
		if n == 0 {
			return httpx.NotFound("Materi tidak ditemukan")
		}
		if _, err := q.SoftDeleteFile(ctx, db.SoftDeleteFileParams{OrgID: c.OrgID, ID: fileID}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "kajian", EntityID: id, Summary: "Menghapus materi kajian " + k.Title,
			Changes: map[string]any{"removed_material_file_id": fileID}})
	})
}

// PublicKajian: kajian mendatang (urut terdekat) diikuti 20 kajian selesai terakhir; tanpa materi.
func (s *Service) PublicKajian(ctx context.Context, orgSlug string, page, limit int) ([]api.PublicKajian, int, error) {
	o, err := s.d.Q.GetPublicOrgBySlug(ctx, orgSlug)
	if err != nil {
		return nil, 0, err
	}
	if !slices.Contains(o.EnabledModules, "masjid") {
		return nil, 0, httpx.ModuleDisabled("masjid")
	}
	up, err := s.d.Q.ListPublicKajianUpcoming(ctx, o.ID)
	if err != nil {
		return nil, 0, err
	}
	done, err := s.d.Q.ListPublicKajianDone(ctx, o.ID)
	if err != nil {
		return nil, 0, err
	}
	all := append(up, done...)
	total := len(all)
	from := (page - 1) * limit
	if from > total {
		from = total
	}
	to := min(from+limit, total)
	out := make([]api.PublicKajian, 0, to-from)
	for _, k := range all[from:to] {
		out = append(out, api.PublicKajian{Category: ptrNonEmpty(k.Category), Description: ptrNonEmpty(k.Description), EndsAt: k.EndsAt, Id: k.ID,
			Location: ptrNonEmpty(k.Location), PosterUrl: posterURL(k.PosterFileID), SpeakerName: k.SpeakerName, StartsAt: k.StartsAt,
			Status: api.KajianStatus(k.Status), Title: k.Title})
	}
	return out, total, nil
}
