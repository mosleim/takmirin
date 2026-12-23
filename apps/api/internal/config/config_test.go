package config

import (
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// signupEnvKeys env pendaftaran/email. Dikosongkan untuk semua tes paket ini karena .env pengembang
// (diteruskan compose) bisa mengisinya dan menggagalkan tes yang tidak mengaturnya sendiri.
var signupEnvKeys = []string{"BASE_DOMAIN", "SIGNUP_ORIGIN", "RESERVED_SLUGS", "RESEND_API_KEY", "MAIL_FROM", "TURNSTILE_SECRET_KEY", "SIGNUP_DAILY_LIMIT"}

func TestMain(m *testing.M) {
	for _, k := range signupEnvKeys {
		_ = os.Unsetenv(k)
	}
	os.Exit(m.Run())
}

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

// setSignupEnv mengosongkan seluruh env pendaftaran/email lalu mengisi yang diberikan.
func setSignupEnv(t *testing.T, env map[string]string) {
	t.Helper()
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "dev")
	for _, k := range signupEnvKeys {
		t.Setenv(k, env[k])
	}
}

func fullSignupEnv() map[string]string {
	return map[string]string{"BASE_DOMAIN": "induk.test", "SIGNUP_ORIGIN": "https://depan.test", "RESEND_API_KEY": "re_x", "MAIL_FROM": "no-reply@induk.test"}
}

func TestSignupConfig(t *testing.T) {
	for _, missing := range []string{"BASE_DOMAIN", "RESEND_API_KEY", "MAIL_FROM"} {
		env := fullSignupEnv()
		env[missing] = "  "
		setSignupEnv(t, env)
		if _, err := Load(); err == nil || !strings.Contains(err.Error(), "SIGNUP_ORIGIN") {
			t.Fatalf("tanpa %s harus ditolak: %v", missing, err)
		}
	}

	env := fullSignupEnv()
	env["SIGNUP_ORIGIN"] = " https://Depan.test/ "
	env["RESERVED_SLUGS"] = " Takmirin-API, ,depan "
	env["TURNSTILE_SECRET_KEY"] = "rahasia"
	env["SIGNUP_DAILY_LIMIT"] = "7"
	setSignupEnv(t, env)
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if !c.SignupEnabled() || !c.MailEnabled() {
		t.Fatal("pendaftaran dan email harus aktif")
	}
	if c.SignupOrigin != "https://depan.test" || c.ResendAPIKey != "re_x" || c.MailFrom != "no-reply@induk.test" || c.TurnstileSecretKey != "rahasia" || c.SignupDailyLimit != 7 {
		t.Fatalf("nilai salah: %+v", c)
	}
	if strings.Join(c.ReservedSlugs, "|") != "takmirin-api|depan" {
		t.Fatalf("RESERVED_SLUGS: %q", c.ReservedSlugs)
	}

	setSignupEnv(t, nil)
	c, err = Load()
	if err != nil {
		t.Fatal(err)
	}
	if c.SignupEnabled() || c.MailEnabled() || c.SignupDailyLimit != 50 || len(c.ReservedSlugs) != 0 {
		t.Fatalf("bawaan salah: %+v", c)
	}

	// Lupa sandi di mode satu domain: email aktif tanpa pendaftaran.
	setSignupEnv(t, map[string]string{"RESEND_API_KEY": "re_x", "MAIL_FROM": "no-reply@x.test"})
	if c, err = Load(); err != nil || !c.MailEnabled() || c.SignupEnabled() {
		t.Fatalf("email saja: %+v %v", c, err)
	}
}

// Label halaman depan yang berada di bawah BASE_DOMAIN terlarang otomatis, tanpa RESERVED_SLUGS.
func TestSignupConfig_ReservesOriginLabel(t *testing.T) {
	for origin, want := range map[string]string{
		"https://daftar.induk.test": "daftar", "https://Daftar.Induk.test:8443": "daftar",
		"https://induk.test": "", "https://a.b.induk.test": "", "https://daftar.lain.test": "", "https://daftarinduk.test": "",
	} {
		env := fullSignupEnv()
		env["SIGNUP_ORIGIN"] = origin
		setSignupEnv(t, env)
		c, err := Load()
		if err != nil {
			t.Fatalf("%q: %v", origin, err)
		}
		if got := strings.Join(c.ReservedSlugs, "|"); got != want {
			t.Fatalf("SIGNUP_ORIGIN %q: ReservedSlugs %q, ingin %q", origin, got, want)
		}
	}
}

func TestSignupConfig_Invalid(t *testing.T) {
	for k, v := range map[string]string{"SIGNUP_ORIGIN": "depan.test", "SIGNUP_DAILY_LIMIT": "banyak"} {
		env := fullSignupEnv()
		env[k] = v
		setSignupEnv(t, env)
		if _, err := Load(); err == nil {
			t.Fatalf("%s=%q harus ditolak", k, v)
		}
	}
	for _, v := range []string{"https://depan.test/daftar", "ftp://depan.test", "https://u@depan.test", "https://depan.test?x=1", "https://"} {
		env := fullSignupEnv()
		env["SIGNUP_ORIGIN"] = v
		setSignupEnv(t, env)
		if _, err := Load(); err == nil {
			t.Fatalf("SIGNUP_ORIGIN=%q harus ditolak", v)
		}
	}
	for _, v := range []string{"0", "-1"} {
		env := fullSignupEnv()
		env["SIGNUP_DAILY_LIMIT"] = v
		setSignupEnv(t, env)
		if _, err := Load(); err == nil {
			t.Fatalf("SIGNUP_DAILY_LIMIT=%q harus ditolak", v)
		}
	}
}

func TestSignupConfig_OriginNormalized(t *testing.T) {
	for in, want := range map[string]string{
		"https://depan.test:443": "https://depan.test", "HTTP://Depan.test:80/": "http://depan.test", "https://depan.test:": "https://depan.test",
		"https://depan.test:80": "https://depan.test:80", "http://depan.test:443": "http://depan.test:443",
		"https://depan.test:8443": "https://depan.test:8443", "https://[::1]:443": "https://[::1]",
	} {
		env := fullSignupEnv()
		env["SIGNUP_ORIGIN"] = in
		setSignupEnv(t, env)
		c, err := Load()
		if err != nil {
			t.Fatalf("%q: %v", in, err)
		}
		if c.SignupOrigin != want {
			t.Fatalf("SIGNUP_ORIGIN %q: dapat %q, ingin %q", in, c.SignupOrigin, want)
		}
	}
	for _, in := range []string{"https://:8080", "https://:443"} {
		env := fullSignupEnv()
		env["SIGNUP_ORIGIN"] = in
		setSignupEnv(t, env)
		if _, err := Load(); err == nil {
			t.Fatalf("SIGNUP_ORIGIN=%q tanpa nama host harus ditolak", in)
		}
	}
}

func TestWarnings(t *testing.T) {
	signup := Config{SignupOrigin: "https://depan.test", ResendAPIKey: "k", MailFrom: "a@b.test"}
	protected := signup
	protected.TurnstileSecretKey = "s"
	for name, tc := range map[string]struct {
		cfg  Config
		want []string // potongan teks, satu per peringatan
	}{
		"tanpa email dan pendaftaran": {Config{}, nil},
		"email lengkap":               {Config{ResendAPIKey: "k", MailFrom: "a@b.test"}, nil},
		"hanya RESEND_API_KEY":        {Config{ResendAPIKey: "k"}, []string{"MAIL_FROM kosong"}},
		"hanya MAIL_FROM":             {Config{MailFrom: "a@b.test"}, []string{"RESEND_API_KEY kosong"}},
		"pendaftaran tanpa Turnstile": {signup, []string{"TURNSTILE_SECRET_KEY"}},
		"pendaftaran terlindung":      {protected, nil},
	} {
		got := tc.cfg.Warnings()
		if len(got) != len(tc.want) {
			t.Fatalf("%s: peringatan = %q, mau %d", name, got, len(tc.want))
		}
		for i, w := range tc.want {
			if !strings.Contains(got[i], w) {
				t.Errorf("%s: %q tidak memuat %q", name, got[i], w)
			}
		}
	}
}

func TestLoad_PlatformSecretMinLength(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "dev")

	t.Setenv("PLATFORM_API_SECRET", strings.Repeat("a", 31))
	_, err := Load()
	require.ErrorContains(t, err, "PLATFORM_API_SECRET minimal 32 karakter")

	t.Setenv("PLATFORM_API_SECRET", " "+strings.Repeat("a", 32)+" ")
	c, err := Load()
	require.NoError(t, err)
	require.True(t, c.PlatformEnabled())
	require.Equal(t, strings.Repeat("a", 32), c.PlatformAPISecret)

	t.Setenv("PLATFORM_API_SECRET", "")
	c, err = Load()
	require.NoError(t, err)
	require.False(t, c.PlatformEnabled())
}
