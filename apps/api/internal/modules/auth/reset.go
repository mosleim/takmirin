package auth

import (
	"context"
	"errors"
	"fmt"
	"html"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/mail"
	"github.com/takmirin/api/internal/platform/tenant"
)

const (
	resetTTL = time.Hour
	// maxResetsPerHour: batas email per alamat di satu organisasi. Sengaja tidak lintas organisasi: siapa pun
	// bisa membuat organisasi berisi alamat korban lalu menghabiskan jatahnya, memblokir pemulihan sandi aslinya.
	maxResetsPerHour = 3
	// maxOrgResetsPerDay: batas email per organisasi per 24 jam, agar satu penyewa tidak bisa menghabiskan
	// kuota pengiriman bersama.
	maxOrgResetsPerDay = 30
)

// errBadResetLink sama untuk semua sebab (acak, terpakai, kedaluwarsa, digantikan, organisasi lain).
func errBadResetLink() error { return httpx.InvalidState("Tautan tidak berlaku") }

// ForgotPassword menerima permintaan tautan. Semua yang bergantung pada ada tidaknya akun (cari pengguna,
// buat token, kirim email) berjalan setelah jawaban, agar isi maupun waktu jawaban tidak membocorkannya.
func (s *Service) ForgotPassword(ctx context.Context, email, ip string) error {
	if !s.forgots.Allow(pauth.IPKey(ip)) {
		return httpx.RateLimited("Terlalu banyak permintaan atur ulang sandi. Coba lagi nanti.")
	}
	slug, err := tenant.Slug(ctx, s.d.Cfg)
	if err != nil {
		return err
	}
	email = strings.ToLower(strings.TrimSpace(email))
	// Peminta anonim: sesi yang kebetulan menempel tidak boleh tercatat sebagai pelaku di audit.
	s.d.Mail.Later(pauth.WithoutClaims(ctx), func(ctx context.Context) (mail.Message, bool, error) {
		return s.issueReset(ctx, slug, email)
	})
	return nil
}

// issueReset mengganti token akun (bila ada dan aktif) lalu menyusun emailnya.
func (s *Service) issueReset(ctx context.Context, slug, email string) (msg mail.Message, send bool, err error) {
	org, err := s.d.Q.GetOrganizationBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return msg, false, nil
	}
	if err != nil {
		return msg, false, fmt.Errorf("auth: lupa sandi: %w", err)
	}
	// Token acak 32 byte; hanya hash-nya yang disimpan.
	token, hash, err := pauth.NewRefreshToken()
	if err != nil {
		return msg, false, err
	}
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		// Urutan kunci: organisasi dulu, baru baris pengguna.
		if err := q.LockPasswordResetOrg(ctx, org.ID); err != nil {
			return err
		}
		u, err := q.LockResetUserByEmail(ctx, db.LockResetUserByEmailParams{OrgID: org.ID, Email: email})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		n, err := q.CountRecentPasswordResets(ctx, db.CountRecentPasswordResetsParams{OrgID: org.ID, Email: email})
		if err != nil || n >= maxResetsPerHour {
			return err
		}
		n, err = q.CountOrgPasswordResets(ctx, org.ID)
		if err != nil || n >= maxOrgResetsPerDay {
			return err
		}
		if err := (repository{q}).retireResets(ctx, org.ID, u.ID); err != nil {
			return err
		}
		if err := q.CreatePasswordReset(ctx, db.CreatePasswordResetParams{OrgID: org.ID, UserID: u.ID, Email: email, TokenHash: hash,
			ExpiresAt: time.Now().Add(resetTTL)}); err != nil {
			return err
		}
		link := tenant.PublicURL(s.d.Cfg, org.Slug) + "/atur-sandi?token=" + url.QueryEscape(token)
		msg, send = resetEmail(u.Email, tenant.PublicURL(s.d.Cfg, org.Slug), link), true
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Other, EntityType: "user", EntityID: u.ID,
			Summary: "Tautan atur ulang sandi diminta", OrgID: org.ID})
	})
	if err != nil {
		return mail.Message{}, false, fmt.Errorf("auth: lupa sandi: %w", err)
	}
	return msg, send, nil
}

// ResetPassword menukar token sekali pakai dengan sandi baru dan mencabut semua sesi, dalam satu transaksi.
func (s *Service) ResetPassword(ctx context.Context, token, password, ip string) error {
	if !s.resets.Allow(pauth.IPKey(ip)) {
		return httpx.RateLimited("Terlalu banyak percobaan. Coba lagi sebentar lagi.")
	}
	slug, err := tenant.Slug(ctx, s.d.Cfg)
	if err != nil {
		return err
	}
	org, err := s.d.Q.GetOrganizationBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return errBadResetLink()
	}
	if err != nil {
		return err
	}
	hash := pauth.HashToken(token)
	// Sesi yang menempel pada permintaan ini bukan pelakunya: pemegang tautan adalah pemilik akun.
	ctx = pauth.WithoutClaims(ctx)
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		userID, err := q.GetPasswordResetUser(ctx, db.GetPasswordResetUserParams{OrgID: org.ID, TokenHash: hash})
		if errors.Is(err, pgx.ErrNoRows) {
			return errBadResetLink()
		}
		if err != nil {
			return err
		}
		// Urutan kunci sama dengan issueReset (pengguna dulu, baru token) agar tidak deadlock.
		u, err := q.LockResetUser(ctx, db.LockResetUserParams{OrgID: org.ID, ID: userID})
		if errors.Is(err, pgx.ErrNoRows) {
			return errBadResetLink()
		}
		if err != nil {
			return err
		}
		// Yang menentukan sekali pakai: pemakaian serentak kedua tidak mendapat baris.
		n, err := q.ConsumePasswordReset(ctx, db.ConsumePasswordResetParams{OrgID: org.ID, TokenHash: hash})
		if err != nil {
			return err
		}
		if n != 1 {
			return errBadResetLink()
		}
		// Argon2 baru dibayar setelah tokennya terbukti sah.
		pwHash, err := pauth.Hash(password)
		if err != nil {
			return err
		}
		repo := repository{q}
		if err := repo.setPassword(ctx, org.ID, u.ID, pwHash); err != nil {
			return err
		}
		if err := repo.revokeAll(ctx, org.ID, u.ID); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "user", EntityID: u.ID,
			Summary: "Mengatur ulang kata sandi lewat email", ActorID: u.ID, OrgID: org.ID})
	})
}

// resetEmail menyusun email atur ulang. Nama organisasi dan nama orang sengaja tidak dimuat: keduanya ditulis
// penyewa dan bisa dipakai menyisipkan tautan atau pesan palsu ke email dari domain pengelola. Organisasi
// dikenali hanya lewat alamatnya, yang dibangun dari setelan.
func resetEmail(to, orgURL, link string) mail.Message {
	const (
		intro  = "Ada permintaan mengatur ulang kata sandi akun Anda di Takmirin."
		action = "Untuk membuat sandi baru, buka tautan ini (berlaku 1 jam, sekali pakai):"
		ignore = "Jika Anda tidak merasa memintanya, abaikan email ini. Sandi Anda tidak berubah."
	)
	text := fmt.Sprintf("Halo,\n\n%s\n\nAlamat: %s\n\n%s\n%s\n\n%s\n", intro, orgURL, action, link, ignore)
	e := html.EscapeString
	body := fmt.Sprintf(`<p>Halo,</p><p>%s</p><p>Alamat: %s</p><p>%s</p><p><a href="%s">%s</a></p><p>%s</p>`,
		intro, e(orgURL), action, e(link), e(link), ignore)
	return mail.Message{To: to, Subject: "Atur ulang kata sandi Takmirin", Text: text, HTML: body}
}
