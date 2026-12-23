package signup

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/signup/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/orgcreate"
	"github.com/takmirin/api/internal/platform/tenant"
)

// Verify menukar token sekali pakai menjadi organisasi beserta super_admin-nya, dalam satu transaksi.
//
// Halaman depan membedakan dua kegagalan: INVALID_STATE (tautan acak, sudah dipakai, atau kedaluwarsa)
// dan CONFLICT (tautan sah, tetapi alamatnya keburu dipakai).
func (s *Service) Verify(ctx context.Context, token, ip string) (api.SignupVerified, error) {
	if !s.verifies.Allow(pauth.IPKey(ip)) {
		return api.SignupVerified{}, httpx.RateLimited("Terlalu banyak percobaan verifikasi. Coba lagi sebentar lagi.")
	}
	var slug string
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		// Verifikasi kedua atas token yang sama menunggu di sini, lalu tidak menemukan baris.
		p, err := q.LockPendingSignupByToken(ctx, pauth.HashToken(token))
		if errors.Is(err, pgx.ErrNoRows) {
			return httpx.InvalidState("Tautan tidak berlaku")
		}
		if err != nil {
			return err
		}
		org, _, err := orgcreate.Create(ctx, tx, q, orgcreate.Params{Name: p.OrgName, Slug: p.Slug, Kind: p.OrgKind,
			Email: p.Email, FullName: p.FullName, PasswordHash: p.PasswordHash, AuditSummary: "lewat pendaftaran mandiri"})
		// Organisasi baru belum punya apa pun, jadi satu-satunya yang bisa bentrok adalah alamatnya.
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23505" {
			return httpx.Conflict(msgTaken)
		}
		if err != nil {
			return err
		}
		slug = org.Slug
		return q.MarkSignupVerified(ctx, db.MarkSignupVerifiedParams{ID: p.ID, OrgID: &org.ID})
	})
	if err != nil {
		return api.SignupVerified{}, err
	}
	return api.SignupVerified{Slug: slug, LoginUrl: tenant.PublicURL(s.d.Cfg, slug) + "/login"}, nil
}
