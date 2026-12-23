package signup

import (
	"context"
	"errors"
	"fmt"
	"unicode/utf8"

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
// Sandi yang diisi saat mendaftar diminta lagi: orang lain yang tahu email dan alamat bisa mendaftar ulang dengan
// sandinya sendiri, dan pemilik kotak surat yang mengeklik tautannya tidak boleh mengaktifkan akun itu.
//
// Halaman depan membedakan dua kegagalan: INVALID_STATE (tautan acak, sudah dipakai, atau kedaluwarsa)
// dan CONFLICT (tautan sah, tetapi alamatnya keburu dipakai).
func (s *Service) Verify(ctx context.Context, token, password, ip string) (api.SignupVerified, error) {
	if !s.verifies.Allow(pauth.IPKey(ip)) {
		return api.SignupVerified{}, httpx.RateLimited("Terlalu banyak percobaan verifikasi. Coba lagi sebentar lagi.")
	}
	tokenHash := pauth.HashToken(token)
	// Argon2 dijalankan di luar transaksi: bila di bawah kunci baris, banjir permintaan atas satu token menghabiskan
	// pool koneksi semua organisasi. Aman tanpa memeriksa ulang hash: token_hash unik dan daftar ulang menyisipkan
	// baris baru (token baru), jadi hash sandi milik token ini tidak bisa berganti; baris yang keburu dipakai,
	// diganti, atau kedaluwarsa tidak lagi ditemukan oleh kunci di bawah.
	p, err := s.d.Q.GetPendingSignupByToken(ctx, tokenHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return api.SignupVerified{}, httpx.InvalidState(msgBadLink)
	}
	if err != nil {
		return api.SignupVerified{}, err
	}
	if err := checkPassword(password, p.PasswordHash); err != nil {
		return api.SignupVerified{}, err
	}
	var slug string
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		// Verifikasi kedua atas token yang sama menunggu di sini, lalu tidak menemukan baris.
		p, err := q.LockPendingSignupByToken(ctx, tokenHash)
		if errors.Is(err, pgx.ErrNoRows) {
			return httpx.InvalidState(msgBadLink)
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

// checkPassword mencocokkan sandi dengan hash permintaan. Sandi di luar batas kontrak daftar pasti tidak cocok,
// jadi ditolak tanpa membayar Argon2.
func checkPassword(password, hash string) error {
	if n := utf8.RuneCountInString(password); n >= minPassword && n <= maxPassword {
		ok, err := pauth.Verify(password, hash)
		if err != nil {
			return httpx.Internal(fmt.Errorf("signup: periksa kata sandi: %w", err))
		}
		if ok {
			return nil
		}
	}
	return httpx.Validation(msgWrongPassword, httpx.FieldError{Field: "password", Message: msgWrongPassword})
}
