package signup

import (
	"context"
	"errors"
	"fmt"
	netmail "net/mail"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/signup/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/tenant"
)

const (
	// requestTTL umur tautan verifikasi; selama itu alamatnya ditahan.
	requestTTL = 24 * time.Hour
	msgTaken   = "Alamat sudah dipakai"
	// msgBadLink: tautan verifikasi acak, sudah dipakai, diganti, atau kedaluwarsa.
	msgBadLink = "Tautan tidak berlaku"
	// msgWrongPassword: sandi verifikasi berbeda dari yang diisi saat mendaftar.
	msgWrongPassword = "Kata sandi tidak cocok dengan yang diisi saat mendaftar"
	// Batas panjang (karakter), sama dengan kontrak.
	maxOrgName, maxFullName, maxEmail = 120, 100, 254
	minPassword, maxPassword          = 12, 128
	// maxPerEmail: batas permintaan per alamat email dalam 24 jam, agar satu kotak surat tidak bisa dibanjiri
	// dengan berganti-ganti IP dan alamat.
	maxPerEmail = 5
)

// Service berisi aturan pendaftaran mandiri.
//
// Permintaan pendaftaran tidak dicatat di audit_logs: audit butuh org_id, dan organisasinya belum ada
// (pengecualian yang disengaja di spek).
type Service struct {
	d        *app.Deps
	signups  *pauth.Limiter // pendaftaran per IP
	checks   *pauth.Limiter // cek alamat per IP
	verifies *pauth.Limiter // verifikasi per IP
}

// NewService membuat Service: 5 pendaftaran per jam, 60 cek alamat dan 20 verifikasi per menit untuk tiap IP.
func NewService(d *app.Deps) *Service {
	return &Service{d: d, signups: pauth.NewLimiter(5, time.Hour), checks: pauth.NewLimiter(60, time.Minute),
		verifies: pauth.NewLimiter(20, time.Minute)}
}

func normalize(s string) string { return strings.ToLower(strings.TrimSpace(s)) }

// available mengembalikan alasan alamat tidak bisa dipakai oleh email; "" = bisa. Bentuk alamat sudah diperiksa.
// Permintaan tertunda milik email yang sama tidak menghalangi (daftar ulang menggantikannya).
func available(ctx context.Context, q *db.Queries, slug, email string) (string, error) {
	used, err := q.SignupSlugUsedByOrg(ctx, slug)
	if err != nil {
		return "", err
	}
	if used {
		return msgTaken, nil
	}
	p, err := q.GetPendingSignupBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && email != "" && strings.EqualFold(p.Email, email)) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	return msgTaken, nil
}

// CheckSlug menjawab apakah alamat masih bisa didaftarkan.
func (s *Service) CheckSlug(ctx context.Context, raw, ip string) (api.SignupSlugStatus, error) {
	if !s.checks.Allow(pauth.IPKey(ip)) {
		return api.SignupSlugStatus{}, httpx.RateLimited("Terlalu banyak pengecekan alamat. Coba lagi sebentar lagi.")
	}
	slug := normalize(raw)
	var reason string
	if err := ValidateSlug(slug, s.d.Cfg.ReservedSlugs); err != nil {
		reason = err.Error()
	} else if reason, err = available(ctx, s.d.Q, slug, ""); err != nil {
		return api.SignupSlugStatus{}, err
	}
	if reason != "" {
		return api.SignupSlugStatus{Available: false, Reason: &reason}, nil
	}
	return api.SignupSlugStatus{Available: true}, nil
}

// cleanName memangkas dan menolak teks yang bisa merusak email atau tampilan (baris baru, karakter kendali,
// pembalik arah teks).
func cleanName(field, label, v string, max int) (string, *httpx.FieldError) {
	v = strings.TrimSpace(v)
	bad := func(msg string) *httpx.FieldError { return &httpx.FieldError{Field: field, Message: label + " " + msg} }
	switch {
	case v == "":
		return v, bad("wajib diisi")
	case utf8.RuneCountInString(v) > max:
		return v, bad(fmt.Sprintf("maksimal %d karakter", max))
	case strings.ContainsFunc(v, func(r rune) bool {
		return unicode.IsControl(r) || unicode.In(r, unicode.Zl, unicode.Zp, unicode.Bidi_Control)
	}):
		return v, bad("memuat karakter yang tidak diizinkan")
	// Nama ditulis peminta anonim dan tampil di aplikasi serta situs publik: jangan sampai membawa tautan.
	case strings.Contains(v, "://") || strings.Contains(strings.ToLower(v), "www."):
		return v, bad("tidak boleh memuat tautan")
	}
	return v, nil
}

// validEmail: alamat saja, tanpa nama tampilan atau daftar, dengan domain bertitik.
func validEmail(s string) bool {
	a, err := netmail.ParseAddress(s)
	if err != nil || a.Name != "" || a.Address != s || len(s) > maxEmail {
		return false
	}
	_, domain, ok := strings.Cut(s, "@")
	return ok && strings.Contains(domain, ".")
}

// validate menormalkan isian dan mengembalikan 422 dengan daftar field yang salah.
func (s *Service) validate(req *api.SignupRequest) error {
	var errs []httpx.FieldError
	add := func(e *httpx.FieldError) {
		if e != nil {
			errs = append(errs, *e)
		}
	}
	var e *httpx.FieldError
	req.OrgName, e = cleanName("org_name", "Nama organisasi", req.OrgName, maxOrgName)
	add(e)
	req.FullName, e = cleanName("full_name", "Nama admin", req.FullName, maxFullName)
	add(e)
	req.Slug, req.Email = normalize(req.Slug), normalize(req.Email)
	if err := ValidateSlug(req.Slug, s.d.Cfg.ReservedSlugs); err != nil {
		add(&httpx.FieldError{Field: "slug", Message: err.Error()})
	}
	if !validEmail(req.Email) {
		add(&httpx.FieldError{Field: "email", Message: "Email tidak valid"})
	}
	if utf8.RuneCountInString(req.Password) < minPassword {
		add(&httpx.FieldError{Field: "password", Message: fmt.Sprintf("Minimal %d karakter", minPassword)})
	}
	if len(errs) > 0 {
		return httpx.Validation(errs[0].Message, errs...)
	}
	return nil
}

func (s *Service) checkHuman(ctx context.Context, token *string, ip string) error {
	if s.d.Cfg.TurnstileSecretKey == "" {
		return nil
	}
	failed := httpx.Validation("Verifikasi anti-bot gagal. Muat ulang halaman lalu coba lagi.",
		httpx.FieldError{Field: "turnstile_token", Message: "Verifikasi anti-bot gagal"})
	if token == nil || *token == "" {
		return failed
	}
	ok, err := verifyTurnstile(ctx, s.d.Cfg.TurnstileVerifyURL, s.d.Cfg.TurnstileSecretKey, *token, ip)
	if err != nil {
		return httpx.Internal(err)
	}
	if !ok {
		return failed
	}
	return nil
}

// Create menyimpan permintaan pendaftaran (menahan alamat) lalu mengirim tautan verifikasi.
// Email dikirim setelah commit; bila gagal, permintaan dihapus sehingga alamat lepas lagi.
func (s *Service) Create(ctx context.Context, req api.SignupRequest, ip string) error {
	// Validasi lebih dulu agar salah ketik tidak menghabiskan jatah.
	if err := s.validate(&req); err != nil {
		return err
	}
	if !s.signups.Allow(pauth.IPKey(ip)) {
		return httpx.RateLimited("Terlalu banyak pendaftaran dari jaringan ini. Coba lagi nanti.")
	}
	if err := s.checkHuman(ctx, req.TurnstileToken, ip); err != nil {
		return err
	}
	// Pemeriksaan awal tanpa kunci, hanya agar permintaan yang pasti ditolak tidak membayar Argon2.
	// Yang menentukan tetap pemeriksaan di store.
	if err := s.admit(ctx, s.d.Q, req.Slug, req.Email); err != nil {
		return err
	}
	hash, err := pauth.Hash(req.Password)
	if err != nil {
		return err
	}
	// Token acak 32 byte; hanya hash-nya yang disimpan.
	token, tokenHash, err := pauth.NewRefreshToken()
	if err != nil {
		return err
	}

	requestID, err := s.store(ctx, db.CreateSignupRequestParams{OrgName: req.OrgName, OrgKind: string(req.OrgKind),
		Slug: req.Slug, FullName: req.FullName, Email: req.Email, PasswordHash: hash, TokenHash: tokenHash,
		ExpiresAt: time.Now().Add(requestTTL)})
	if err != nil {
		return err
	}

	// Lepas dari konteks request: klien yang putus tidak boleh meninggalkan alamat tertahan tanpa email.
	bg := context.WithoutCancel(ctx)
	link := s.d.Cfg.SignupOrigin + "/verifikasi?token=" + url.QueryEscape(token)
	msg := verificationEmail(req.Email, tenant.PublicURL(s.d.Cfg, req.Slug), link)
	if err := s.d.Mail.Sender.Send(bg, msg); err != nil {
		if derr := s.d.Q.DeleteSignupRequest(bg, requestID); derr != nil {
			err = errors.Join(err, derr)
		}
		return httpx.Internal(fmt.Errorf("signup: kirim email verifikasi: %w", err))
	}
	return nil
}

// admit memeriksa batas harian, batas per email, dan ketersediaan alamat.
func (s *Service) admit(ctx context.Context, q *db.Queries, slug, email string) error {
	n, err := q.CountRecentSignups(ctx)
	if err != nil {
		return err
	}
	if n >= int64(s.d.Cfg.SignupDailyLimit) {
		return httpx.RateLimited("Batas pendaftaran dalam 24 jam sudah tercapai. Coba lagi nanti.")
	}
	n, err = q.CountRecentSignupsByEmail(ctx, email)
	if err != nil {
		return err
	}
	if n >= maxPerEmail {
		return httpx.RateLimited("Terlalu banyak pendaftaran untuk email ini. Coba lagi nanti.")
	}
	reason, err := available(ctx, q, slug, email)
	if err != nil {
		return err
	}
	if reason != "" {
		return httpx.Conflict(reason)
	}
	return nil
}

// store menjalankan admit di bawah kunci, lalu mengganti/menyisipkan permintaan dalam transaksi yang sama.
func (s *Service) store(ctx context.Context, p db.CreateSignupRequestParams) (id uuid.UUID, err error) {
	err = s.d.Tx(ctx, func(_ pgx.Tx, q *db.Queries) error {
		if err := q.LockSignup(ctx); err != nil {
			return err
		}
		if err := s.admit(ctx, q, p.Slug, p.Email); err != nil {
			return err
		}
		// Melepas permintaan lama milik email yang sama (tautannya mati) dan yang sudah kedaluwarsa.
		if err := q.ReleaseSignupSlug(ctx, db.ReleaseSignupSlugParams{Slug: p.Slug, Email: p.Email}); err != nil {
			return err
		}
		id, err = q.CreateSignupRequest(ctx, p)
		return err
	})
	return id, err
}
