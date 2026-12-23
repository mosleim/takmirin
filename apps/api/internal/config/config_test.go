package config

import (
	"strings"
	"testing"
)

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

func TestLoad_RejectsWeakOrPlaceholderSecretsInProduction(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "production")
	good := "0123456789abcdef0123456789abcdef"
	for _, tc := range []struct{ name, jwt, vapid string }{
		{"jwt pendek", "pendek", ""},
		{"jwt placeholder", "GANTI-dengan-hasil-openssl-rand-hex-32", ""},
		{"vapid placeholder", good, "GANTI-kunci"},
		{"vapid kosong", good, ""},
	} {
		t.Setenv("JWT_SECRET", tc.jwt)
		t.Setenv("VAPID_PUBLIC_KEY", tc.vapid)
		t.Setenv("VAPID_PRIVATE_KEY", tc.vapid)
		if _, err := Load(); err == nil {
			t.Fatalf("%s: harus ditolak", tc.name)
		}
	}
	t.Setenv("JWT_SECRET", good)
	t.Setenv("VAPID_PUBLIC_KEY", "BKunciPublikAsli")
	t.Setenv("VAPID_PRIVATE_KEY", "KunciPrivatAsli")
	if _, err := Load(); err != nil {
		t.Fatalf("secret kuat harus lolos: %v", err)
	}
}

func TestLoad_BaseDomainNormalized(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "dev")
	for in, want := range map[string]string{"": "", "  ": "", "induk.test": "induk.test", " .Induk.Test. ": "induk.test", "localhost": "localhost", "takmirin.localhost": "takmirin.localhost", "a-1.xn--p1ai": "a-1.xn--p1ai"} {
		t.Setenv("BASE_DOMAIN", in)
		c, err := Load()
		if err != nil {
			t.Fatal(err)
		}
		if c.BaseDomain != want {
			t.Fatalf("BASE_DOMAIN %q: dapat %q, ingin %q", in, c.BaseDomain, want)
		}
	}
}

func TestLoad_BaseDomainRejectsNonDomain(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "dev")
	for _, in := range []string{"https://induk.test", "induk.test/", "induk.test:443", "induk .test", "induk.test\tlain.test", "*.example.org", ".", "..", "a..b", "-a.test", "a-.test", "a_b.test", "induk.test,lain.test", strings.Repeat("a", 64) + ".test"} {
		t.Setenv("BASE_DOMAIN", in)
		if _, err := Load(); err == nil {
			t.Fatalf("BASE_DOMAIN %q harus ditolak", in)
		}
	}
	t.Setenv("BASE_DOMAIN", "\t induk.test\r\n")
	c, err := Load()
	if err != nil || c.BaseDomain != "induk.test" {
		t.Fatalf("spasi tepi harus dibuang: %q %v", c.BaseDomain, err)
	}
}
