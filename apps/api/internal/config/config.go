// Package config memuat konfigurasi dari environment.
package config

import (
	"errors"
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
	Version      string
}

// hostnameRe: label huruf kecil/angka/tanda hubung (1-63, tidak diawali atau diakhiri hubung), dipisah titik.
var hostnameRe = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$`)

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
	}
	// Diisi tetapi tidak menjadi nama host (mis. "." atau "*.induk.example") harus gagal, bukan diam-diam satu domain.
	if strings.TrimSpace(os.Getenv("BASE_DOMAIN")) != "" && !hostnameRe.MatchString(c.BaseDomain) {
		return c, errors.New("BASE_DOMAIN hanya nama domain (mis. induk.example), tanpa skema, port, path, atau spasi")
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

func get(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
