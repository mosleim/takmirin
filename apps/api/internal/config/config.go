// Package config memuat konfigurasi dari environment.
package config

import (
	"errors"
	"os"
	"strconv"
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
	VapidPublic    string
	VapidPrivate   string
	VapidSubject   string
	// TrustedProxy: daftar IP/CIDR (dipisah koma) proxy yang boleh dipercaya header X-Forwarded-For/X-Real-IP. Kosong = abaikan header.
	TrustedProxy string
	Version      string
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
		DefaultOrgSlug: get("DEFAULT_ORG_SLUG", "al-hikmah"),
		VapidPublic:    os.Getenv("VAPID_PUBLIC_KEY"),
		VapidPrivate:   os.Getenv("VAPID_PRIVATE_KEY"),
		VapidSubject:   os.Getenv("VAPID_SUBJECT"),
		TrustedProxy:   os.Getenv("TRUSTED_PROXY"),
		Version:        "dev",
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
	return c, nil
}

func get(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
