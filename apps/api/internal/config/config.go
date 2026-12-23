// Package config memuat konfigurasi dari environment.
package config

import (
	"errors"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

// Config berisi seluruh pengaturan runtime. Nilai berasal dari env (lihat .env.example).
type Config struct {
	AppEnv         string
	Addr           string
	DatabaseURL    string
	JWTSecret      string
	CookieSecure   bool
	StorageDir     string
	ChromeBin      string
	PublicBaseURL  string
	DefaultOrgSlug string
	// BaseDomain: bila diisi, tiap organisasi dilayani di <slug>.<BaseDomain> (huruf kecil, tanpa titik tepi). Kosong = satu organisasi.
	BaseDomain   string
	VapidPublic  string
	VapidPrivate string
	VapidSubject string
	// TrustedProxy: daftar IP/CIDR (dipisah koma) proxy yang boleh dipercaya header X-Forwarded-For/X-Real-IP. Kosong = abaikan header.
	TrustedProxy string
	// SignupOrigin: origin halaman depan (skema://host, huruf kecil). Diisi = pendaftaran mandiri aktif.
	SignupOrigin string
	// ReservedSlugs: alamat terlarang tambahan (RESERVED_SLUGS, huruf kecil), di luar daftar bawaan.
	ReservedSlugs      []string
	ResendAPIKey       string
	MailFrom           string
	TurnstileSecretKey string
	// SignupDailyLimit: batas pendaftaran per hari, di bawah kuota Resend.
	SignupDailyLimit int
	// PlatformAPISecret: rahasia pengelola layanan (PLATFORM_API_SECRET). Diisi = API platform aktif.
	PlatformAPISecret string
	// TurnstileVerifyURL hanya diisi tes (tidak ada env-nya); kosong = siteverify Cloudflare.
	TurnstileVerifyURL string
	Version            string
}

// hostnameRe: label huruf kecil/angka/tanda hubung (1-63, tidak diawali atau diakhiri hubung), dipisah titik.
var hostnameRe = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$`)

// MailEnabled true bila email keluar bisa dikirim.
func (c Config) MailEnabled() bool { return c.ResendAPIKey != "" && c.MailFrom != "" }

// SignupEnabled true bila pendaftaran mandiri diaktifkan.
func (c Config) SignupEnabled() bool { return c.SignupOrigin != "" }

// PlatformEnabled true bila API platform (dipakai pengelola layanan) diaktifkan.
func (c Config) PlatformEnabled() bool { return c.PlatformAPISecret != "" }

// Warnings setelan yang sah tetapi hampir pasti keliru; dicatat saat server mulai.
func (c Config) Warnings() []string {
	var w []string
	switch {
	case c.ResendAPIKey != "" && c.MailFrom == "":
		w = append(w, "MAIL_FROM kosong: email keluar mati (RESEND_API_KEY dan MAIL_FROM harus diisi keduanya)")
	case c.ResendAPIKey == "" && c.MailFrom != "":
		w = append(w, "RESEND_API_KEY kosong: email keluar mati (RESEND_API_KEY dan MAIL_FROM harus diisi keduanya)")
	}
	if c.SignupEnabled() && c.TurnstileSecretKey == "" {
		w = append(w, "pendaftaran aktif tanpa TURNSTILE_SECRET_KEY: tidak ada penahan pendaftaran otomatis; wajib di server publik")
	}
	return w
}

// IsDev true bila APP_ENV kosong atau "dev".
func (c Config) IsDev() bool { return c.AppEnv == "" || c.AppEnv == "dev" }

// Load membaca env dan gagal cepat bila JWT_SECRET kosong di luar dev.
func Load() (Config, error) {
	c := Config{
		AppEnv:         get("APP_ENV", "dev"),
		Addr:           get("HTTP_ADDR", ":8080"),
		DatabaseURL:    os.Getenv("DATABASE_URL"),
		JWTSecret:      os.Getenv("JWT_SECRET"),
		StorageDir:     get("STORAGE_DIR", "/data/storage"),
		ChromeBin:      get("CHROME_BIN", "/usr/bin/chromium"),
		PublicBaseURL:  get("PUBLIC_BASE_URL", "http://localhost:5173"),
		DefaultOrgSlug: get("DEFAULT_ORG_SLUG", "organisasi"),
		BaseDomain:     strings.ToLower(strings.TrimFunc(os.Getenv("BASE_DOMAIN"), func(r rune) bool { return r == '.' || unicode.IsSpace(r) })),
		VapidPublic:    os.Getenv("VAPID_PUBLIC_KEY"),
		VapidPrivate:   os.Getenv("VAPID_PRIVATE_KEY"),
		VapidSubject:   os.Getenv("VAPID_SUBJECT"),
		TrustedProxy:   os.Getenv("TRUSTED_PROXY"),
		Version:        "dev",

		SignupOrigin:       strings.ToLower(strings.TrimRight(trimEnv("SIGNUP_ORIGIN"), "/")),
		ResendAPIKey:       trimEnv("RESEND_API_KEY"),
		MailFrom:           trimEnv("MAIL_FROM"),
		TurnstileSecretKey: trimEnv("TURNSTILE_SECRET_KEY"),
		SignupDailyLimit:   50,
		PlatformAPISecret:  trimEnv("PLATFORM_API_SECRET"),
	}
	for _, s := range strings.Split(os.Getenv("RESERVED_SLUGS"), ",") {
		if s = strings.ToLower(strings.TrimSpace(s)); s != "" {
			c.ReservedSlugs = append(c.ReservedSlugs, s)
		}
	}
	if v := trimEnv("SIGNUP_DAILY_LIMIT"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return c, errors.New("SIGNUP_DAILY_LIMIT harus angka lebih dari 0")
		}
		c.SignupDailyLimit = n
	}
	// Diisi tetapi tidak menjadi nama host (mis. "." atau "*.induk.example") harus gagal, bukan diam-diam satu domain.
	if strings.TrimSpace(os.Getenv("BASE_DOMAIN")) != "" && !hostnameRe.MatchString(c.BaseDomain) {
		return c, errors.New("BASE_DOMAIN hanya nama domain (mis. induk.example), tanpa skema, port, path, atau spasi")
	}
	if c.PlatformEnabled() && len(c.PlatformAPISecret) < 32 {
		return c, errors.New("PLATFORM_API_SECRET minimal 32 karakter (buat: openssl rand -hex 32)")
	}
	if c.SignupEnabled() {
		// Harus sama persis dengan header Origin (dipakai CORS) dan menjadi awalan tautan email.
		u, err := url.Parse(c.SignupOrigin)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || c.SignupOrigin != u.Scheme+"://"+u.Host {
			return c, errors.New("SIGNUP_ORIGIN hanya origin (mis. https://takmirin.example.org), tanpa path atau query")
		}
		// Browser tidak menyertakan port bawaan (atau titik dua kosong) pada header Origin.
		port := u.Port()
		if port == "" || (u.Scheme == "https" && port == "443") || (u.Scheme == "http" && port == "80") {
			c.SignupOrigin = strings.TrimSuffix(c.SignupOrigin, ":"+port)
		}
		if c.BaseDomain == "" || !c.MailEnabled() {
			return c, errors.New("SIGNUP_ORIGIN membutuhkan BASE_DOMAIN, RESEND_API_KEY, dan MAIL_FROM")
		}
		// Halaman depan yang tinggal di bawah BASE_DOMAIN: alamatnya tidak boleh didaftarkan organisasi.
		if label, ok := strings.CutSuffix(u.Hostname(), "."+c.BaseDomain); ok && !strings.Contains(label, ".") {
			c.ReservedSlugs = append(c.ReservedSlugs, label)
		}
	}
	if v := os.Getenv("COOKIE_SECURE"); v != "" {
		b, err := strconv.ParseBool(v)
		if err != nil {
			return c, errors.New("COOKIE_SECURE harus true/false")
		}
		c.CookieSecure = b
	}
	if c.DatabaseURL == "" {
		return c, errors.New("DATABASE_URL wajib diisi")
	}
	if c.JWTSecret == "" && !c.IsDev() {
		return c, errors.New("JWT_SECRET wajib diisi di luar dev")
	}
	if !c.IsDev() && c.AppEnv != "test" {
		if len(c.JWTSecret) < 32 || isPlaceholder(c.JWTSecret) {
			return c, errors.New("JWT_SECRET minimal 32 karakter dan bukan nilai contoh/placeholder (buat: openssl rand -hex 32)")
		}
		if c.VapidPublic == "" || c.VapidPrivate == "" || isPlaceholder(c.VapidPublic) || isPlaceholder(c.VapidPrivate) {
			return c, errors.New("VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY wajib diisi dan tidak boleh placeholder; buat pasangan kunci sendiri (docs/OPERATIONS.md)")
		}
	}
	return c, nil
}

// isPlaceholder true bila nilai tampak sebagai contoh yang belum diganti (mengandung GANTI/CHANGE-ME/CHANGEME/EXAMPLE).
func isPlaceholder(v string) bool {
	u := strings.ToUpper(v)
	for _, m := range []string{"GANTI", "CHANGE-ME", "CHANGEME", "EXAMPLE"} {
		if strings.Contains(u, m) {
			return true
		}
	}
	return false
}

func trimEnv(k string) string { return strings.TrimSpace(os.Getenv(k)) }

func get(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
