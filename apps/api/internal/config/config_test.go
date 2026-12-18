package config

import "testing"

func TestLoad_JWTSecretRequiredOutsideDev(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JWT_SECRET", "")
	t.Setenv("APP_ENV", "production")
	if _, err := Load(); err == nil {
		t.Fatal("harus gagal tanpa JWT_SECRET di production")
	}
	t.Setenv("APP_ENV", "dev")
	if _, err := Load(); err != nil {
		t.Fatalf("dev tanpa JWT_SECRET harus lolos: %v", err)
	}
}
