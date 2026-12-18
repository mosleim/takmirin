package users

import (
	"context"
	"crypto/rand"
	"math/big"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/users/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Service aturan bisnis manajemen user.
type Service struct{ d *app.Deps }

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d} }

var sortAllowlist = map[string]bool{
	"full_name": true, "-full_name": true, "email": true, "-email": true, "role": true, "-role": true,
	"created_at": true, "-created_at": true, "last_login_at": true, "-last_login_at": true,
}

// escapeLike meloloskan wildcard LIKE agar pencarian bersifat literal.
func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// List mengembalikan halaman user org.
func (s *Service) List(ctx context.Context, orgID uuid.UUID, p api.ListUsersParams, page, limit int) ([]db.User, int64, error) {
	sort := ""
	if p.Sort != nil {
		sort = *p.Sort
		if !sortAllowlist[sort] {
			return nil, 0, httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan full_name, email, role, created_at, atau last_login_at"})
		}
	}
	var role, q *string
	if p.Role != nil {
		r := string(*p.Role)
		role = &r
	}
	if p.Q != nil && strings.TrimSpace(*p.Q) != "" {
		e := escapeLike(strings.TrimSpace(*p.Q))
		q = &e
	}
	repo := repository{s.d.Q}
	total, err := repo.count(ctx, db.CountUsersParams{OrgID: orgID, Role: role, IsActive: p.IsActive, Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := repo.list(ctx, db.ListUsersParams{OrgID: orgID, Role: role, IsActive: p.IsActive, Q: q, Sort: sort,
		RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	return rows, total, err
}

// Get mengambil satu user.
func (s *Service) Get(ctx context.Context, orgID, id uuid.UUID) (db.User, error) {
	return repository{s.d.Q}.get(ctx, orgID, id)
}

func (s *Service) checkMember(ctx context.Context, q *db.Queries, orgID uuid.UUID, member *uuid.UUID) error {
	if member == nil {
		return nil
	}
	ok, err := repository{q}.memberExists(ctx, orgID, *member)
	if err != nil {
		return err
	}
	if !ok {
		return httpx.Validation("Anggota tidak ditemukan", httpx.FieldError{Field: "member_id", Message: "Anggota tidak ditemukan"})
	}
	return nil
}

// Create membuat user baru.
func (s *Service) Create(ctx context.Context, c pauth.Claims, req api.CreateUserRequest) (db.User, error) {
	hash, err := pauth.Hash(req.Password)
	if err != nil {
		return db.User{}, err
	}
	var u db.User
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		if err := s.checkMember(ctx, q, c.OrgID, req.MemberId); err != nil {
			return err
		}
		var err error
		u, err = repository{q}.create(ctx, db.CreateUserParams{OrgID: c.OrgID, Email: string(req.Email), PasswordHash: hash,
			FullName: strings.TrimSpace(req.FullName), Role: string(req.Role), MemberID: req.MemberId})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "user", EntityID: u.ID,
			Summary: "Membuat pengguna " + u.FullName, Changes: map[string]any{"email": u.Email, "role": u.Role}})
	})
	return u, err
}

// Update mengubah nama/role/status/anggota terkait. Tidak boleh menonaktifkan diri sendiri atau super_admin terakhir.
func (s *Service) Update(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateUserRequest) (db.User, error) {
	var out db.User
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.get(ctx, c.OrgID, id)
		if err != nil {
			return err
		}
		deactivating := req.IsActive != nil && !*req.IsActive && old.IsActive
		demoting := req.Role != nil && string(*req.Role) != "super_admin" && old.Role == "super_admin"
		if deactivating && id == c.UserID {
			return httpx.InvalidState("Anda tidak dapat menonaktifkan akun sendiri")
		}
		if (deactivating || demoting) && old.Role == "super_admin" && old.IsActive {
			if n, err := repo.activeSuperAdmins(ctx, c.OrgID); err != nil {
				return err
			} else if n <= 1 {
				return httpx.InvalidState("Tidak dapat menonaktifkan atau menurunkan super admin terakhir")
			}
		}
		if err := s.checkMember(ctx, q, c.OrgID, req.MemberId); err != nil {
			return err
		}
		var role *string
		if req.Role != nil {
			r := string(*req.Role)
			role = &r
		}
		out, err = repo.update(ctx, db.UpdateUserParams{OrgID: c.OrgID, ID: id, FullName: req.FullName, Role: role, IsActive: req.IsActive, MemberID: req.MemberId})
		if err != nil {
			return err
		}
		if deactivating || (role != nil && *role != old.Role) {
			// Token akses lama tetap berlaku sampai kedaluwarsa (<= 15 menit); refresh dicabut agar tidak diperpanjang.
			if err := repo.revokeTokens(ctx, c.OrgID, id); err != nil {
				return err
			}
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "user", EntityID: id,
			Summary: "Mengubah pengguna " + out.FullName, Changes: audit.Diff(userView(old), userView(out))})
	})
	return out, err
}

func userView(u db.User) map[string]any {
	return map[string]any{"full_name": u.FullName, "role": u.Role, "is_active": u.IsActive, "member_id": u.MemberID}
}

// Delete soft delete. Tidak boleh menghapus diri sendiri atau super_admin terakhir.
func (s *Service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.get(ctx, c.OrgID, id)
		if err != nil {
			return err
		}
		if id == c.UserID {
			return httpx.InvalidState("Anda tidak dapat menghapus akun sendiri")
		}
		if old.Role == "super_admin" && old.IsActive {
			if n, err := repo.activeSuperAdmins(ctx, c.OrgID); err != nil {
				return err
			} else if n <= 1 {
				return httpx.InvalidState("Tidak dapat menghapus super admin terakhir")
			}
		}
		if _, err := repo.softDelete(ctx, c.OrgID, id); err != nil {
			return err
		}
		if err := repo.revokeTokens(ctx, c.OrgID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "user", EntityID: id, Summary: "Menghapus pengguna " + old.FullName})
	})
}

const pwAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"

// ResetPassword membuat sandi acak 12 karakter, mengembalikannya sekali, dan mencabut semua sesi user.
func (s *Service) ResetPassword(ctx context.Context, c pauth.Claims, id uuid.UUID) (string, error) {
	b := make([]byte, 12)
	for i := range b {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(pwAlphabet))))
		if err != nil {
			return "", err
		}
		b[i] = pwAlphabet[n.Int64()]
	}
	pw := string(b)
	hash, err := pauth.Hash(pw)
	if err != nil {
		return "", err
	}
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		u, err := repo.get(ctx, c.OrgID, id)
		if err != nil {
			return err
		}
		if err := repo.setPassword(ctx, c.OrgID, id, hash); err != nil {
			return err
		}
		if err := repo.revokeTokens(ctx, c.OrgID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "user", EntityID: id, Summary: "Mereset kata sandi " + u.FullName})
	})
	return pw, err
}

// UpdateMyProfile mengubah full_name milik sendiri.
func (s *Service) UpdateMyProfile(ctx context.Context, c pauth.Claims, name string) (db.User, error) {
	var out db.User
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.get(ctx, c.OrgID, c.UserID)
		if err != nil {
			return err
		}
		out, err = repo.updateFullName(ctx, c.OrgID, c.UserID, strings.TrimSpace(name))
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "user", EntityID: c.UserID,
			Summary: "Mengubah profil", Changes: audit.Diff(userView(old), userView(out))})
	})
	return out, err
}
