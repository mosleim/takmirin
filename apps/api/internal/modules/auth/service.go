package auth

import (
	"context"
	"errors"
	"net/netip"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/auth/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/rbac"
	"github.com/takmirin/api/internal/platform/tenant"
)

const msgBadLogin = "Email atau kata sandi salah"

// session adalah trio token yang dipasang sebagai cookie.
type session struct{ access, refresh, csrf string }

// Service berisi aturan bisnis sesi.
type Service struct {
	d       *app.Deps
	limiter *pauth.Limiter
	once    sync.Once
	dummy   string         // hash palsu agar waktu respons email tak dikenal ~ sama dengan password salah
	forgots *pauth.Limiter // permintaan lupa sandi per IP
	resets  *pauth.Limiter // percobaan atur ulang per IP
}

// NewService membuat Service dengan rate limiter login 5 kegagalan/menit per IP+organisasi+email.
func NewService(d *app.Deps) *Service {
	return &Service{d: d, limiter: pauth.NewLimiter(5, time.Minute), forgots: pauth.NewLimiter(10, time.Hour),
		resets: pauth.NewLimiter(20, time.Minute)}
}

func parseIP(s string) *netip.Addr {
	if a, err := netip.ParseAddr(s); err == nil {
		return &a
	}
	return nil
}

func (s *Service) newSession(ctx context.Context, u db.User, q *db.Queries, family uuid.UUID, ip, ua string) (session, uuid.UUID, error) {
	access, _, err := s.d.Auth.IssueAccess(pauth.Claims{UserID: u.ID, OrgID: u.OrgID, Role: u.Role})
	if err != nil {
		return session{}, uuid.Nil, err
	}
	raw, hash, err := pauth.NewRefreshToken()
	if err != nil {
		return session{}, uuid.Nil, err
	}
	csrf, err := pauth.NewCSRFToken()
	if err != nil {
		return session{}, uuid.Nil, err
	}
	id, err := repository{q}.createToken(ctx, u.OrgID, u.ID, family, hash, parseIP(ip), ua)
	return session{access, raw, csrf}, id, err
}

// Login memverifikasi kredensial dan membuat sesi (family refresh token baru).
func (s *Service) Login(ctx context.Context, email, password, ip, ua string) (session, api.Me, error) {
	slug, err := tenant.Slug(ctx, s.d.Cfg)
	if err != nil {
		return session{}, api.Me{}, err
	}
	key := ip + "|" + slug + "|" + strings.ToLower(email)
	if s.limiter.Blocked(key) {
		return session{}, api.Me{}, httpx.RateLimited("Terlalu banyak percobaan masuk. Coba lagi sebentar lagi.")
	}
	s.once.Do(func() { s.dummy, _ = pauth.Hash("dummy-password") })

	u, err := repository{s.d.Q}.loginUser(ctx, slug, email)
	hash := s.dummy
	if err == nil {
		hash = u.PasswordHash
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return session{}, api.Me{}, err
	}
	ok, verr := pauth.Verify(password, hash)
	if err != nil || verr != nil || !ok || !u.IsActive {
		s.limiter.Fail(key)
		return session{}, api.Me{}, httpx.Unauthenticated(msgBadLogin)
	}
	s.limiter.Reset(key)

	var sess session
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		var err error
		if sess, _, err = s.newSession(ctx, u, q, uuid.New(), ip, ua); err != nil {
			return err
		}
		if err := (repository{q}).touchLastLogin(ctx, u.OrgID, u.ID); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Login, EntityType: "user", EntityID: u.ID,
			Summary: "Masuk ke aplikasi", ActorID: u.ID, OrgID: u.OrgID})
	})
	if err != nil {
		return session{}, api.Me{}, err
	}
	me, err := s.buildMe(ctx, u)
	return sess, me, err
}

// Refresh merotasi refresh token. Pemakaian ulang token yang sudah dirotasi mencabut seluruh family.
// Di mode subdomain, token organisasi lain ditolak tanpa efek apa pun.
func (s *Service) Refresh(ctx context.Context, raw, ip, ua string) (session, error) {
	multi := s.d.Cfg.BaseDomain != ""
	org, found := tenant.FromContext(ctx)
	if multi && !found {
		return session{}, httpx.OrgNotFound()
	}
	if raw == "" {
		return session{}, httpx.Unauthenticated("Sesi tidak ditemukan")
	}
	var sess session
	reused := false
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		tok, err := repo.tokenForUpdate(ctx, pauth.HashToken(raw))
		if errors.Is(err, pgx.ErrNoRows) {
			return httpx.Unauthenticated("Sesi tidak valid")
		}
		if err != nil {
			return err
		}
		if multi && tok.OrgID != org.ID {
			return httpx.Unauthenticated("Sesi tidak valid")
		}
		if tok.RevokedAt != nil {
			// Reuse terdeteksi: cabut seluruh family dan catat; commit dulu, lalu balas 401.
			if err := repo.revokeFamily(ctx, tok.OrgID, tok.FamilyID); err != nil {
				return err
			}
			if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Other, EntityType: "session", EntityID: tok.FamilyID,
				Summary: "Refresh token dipakai ulang; seluruh sesi dicabut", ActorID: tok.UserID, OrgID: tok.OrgID}); err != nil {
				return err
			}
			reused = true
			return nil // commit pencabutan family; 401 dibalas setelah transaksi
		}
		if time.Now().After(tok.ExpiresAt) {
			return httpx.Unauthenticated("Sesi sudah berakhir")
		}
		u, err := repo.user(ctx, tok.OrgID, tok.UserID)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && !u.IsActive) {
			return httpx.Unauthenticated("Akun tidak aktif")
		}
		if err != nil {
			return err
		}
		var newID uuid.UUID
		if sess, newID, err = s.newSession(ctx, u, q, tok.FamilyID, ip, ua); err != nil {
			return err
		}
		n, err := repo.rotate(ctx, tok.OrgID, tok.ID, newID)
		if err != nil {
			return err
		}
		if n != 1 {
			return httpx.Unauthenticated("Sesi tidak valid")
		}
		return nil
	})
	if err == nil && reused {
		return session{}, httpx.Unauthenticated("Sesi tidak valid")
	}
	return sess, err
}

// Logout mencabut family refresh token milik sesi ini (bila cookie ada) dan mencatat audit.
func (s *Service) Logout(ctx context.Context, c pauth.Claims, raw string) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		if raw != "" {
			tok, err := repo.tokenForUpdate(ctx, pauth.HashToken(raw))
			if err == nil && tok.UserID == c.UserID && tok.OrgID == c.OrgID {
				if err := repo.revokeFamily(ctx, c.OrgID, tok.FamilyID); err != nil {
					return err
				}
			} else if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Logout, EntityType: "user", EntityID: c.UserID, Summary: "Keluar dari aplikasi"})
	})
}

// Me membangun profil sesi untuk klaim ini.
func (s *Service) Me(ctx context.Context, c pauth.Claims) (api.Me, error) {
	u, err := repository{s.d.Q}.user(ctx, c.OrgID, c.UserID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !u.IsActive) {
		return api.Me{}, httpx.Unauthenticated("Akun tidak aktif")
	}
	if err != nil {
		return api.Me{}, err
	}
	return s.buildMe(ctx, u)
}

// ChangePassword mengganti sandi dan mencabut semua sesi lain.
func (s *Service) ChangePassword(ctx context.Context, c pauth.Claims, current, next, raw string) error {
	repo := repository{s.d.Q}
	u, err := repo.user(ctx, c.OrgID, c.UserID)
	if err != nil {
		return err
	}
	if ok, _ := pauth.Verify(current, u.PasswordHash); !ok {
		return httpx.Validation("Kata sandi saat ini salah", httpx.FieldError{Field: "current_password", Message: "Kata sandi saat ini salah"})
	}
	if len(next) < 8 {
		return httpx.Validation("Kata sandi baru minimal 8 karakter", httpx.FieldError{Field: "new_password", Message: "Minimal 8 karakter"})
	}
	hash, err := pauth.Hash(next)
	if err != nil {
		return err
	}
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		if err := repo.setPassword(ctx, c.OrgID, c.UserID, hash); err != nil {
			return err
		}
		family := uuid.Nil
		if raw != "" {
			if tok, err := repo.tokenForUpdate(ctx, pauth.HashToken(raw)); err == nil && tok.UserID == c.UserID && tok.RevokedAt == nil {
				family = tok.FamilyID
			}
		}
		if family == uuid.Nil {
			err = repo.revokeAll(ctx, c.OrgID, c.UserID)
		} else {
			err = repo.revokeExcept(ctx, c.OrgID, c.UserID, family)
		}
		if err != nil {
			return err
		}
		if err := repo.retireResets(ctx, c.OrgID, c.UserID); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "user", EntityID: c.UserID, Summary: "Mengganti kata sandi"})
	})
}

func (s *Service) buildMe(ctx context.Context, u db.User) (api.Me, error) {
	org, mods, err := repository{s.d.Q}.meData(ctx, u.OrgID)
	if err != nil {
		return api.Me{}, err
	}
	access, err := s.d.Q.GetOrganizationAccess(ctx, u.OrgID)
	if err != nil {
		return api.Me{}, err
	}
	perms := rbac.Permissions(u.Role)
	me := api.Me{
		User: api.User{
			CreatedAt: u.CreatedAt, Email: openapi_types.Email(u.Email), FullName: u.FullName,
			HasSignature: u.SignatureFileID != nil, Id: u.ID, IsActive: u.IsActive, LastLoginAt: u.LastLoginAt,
			MemberId: u.MemberID, Role: api.Role(u.Role), UpdatedAt: u.UpdatedAt,
		},
		Permissions:    make([]api.Permission, len(perms)),
		EnabledModules: make([]api.ModuleKey, len(mods)),
		Org:            api.OrgBrief{Id: org.ID, Name: org.Name, ShortName: org.ShortName, Slug: org.Slug},
		Access: &api.OrgAccess{
			Level: api.AccessLevel(access.Access), Until: access.AccessUntil, PayUrl: access.AccessPayUrl,
		},
	}
	for i, p := range perms {
		me.Permissions[i] = api.Permission(p)
	}
	for i, m := range mods {
		me.EnabledModules[i] = api.ModuleKey(m)
	}
	if org.LogoFileID != nil {
		url := "/api/v1/public/files/" + org.LogoFileID.String()
		me.Org.LogoUrl = &url
	}
	return me, nil
}
