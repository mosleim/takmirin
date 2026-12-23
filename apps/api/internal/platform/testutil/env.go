// Package testutil: lingkungan tes dengan Postgres asli (skema terisolasi per tes), router lengkap, dan klien HTTP.
package testutil

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog"
	"github.com/stretchr/testify/require"
	"net/http"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/app/server"
	"github.com/takmirin/api/internal/config"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/mail"
	"github.com/takmirin/api/internal/spec"
)

// Password default semua user tes.
const Password = "Password123!"

// DefaultSlug slug org default env (= config.DefaultOrgSlug).
const DefaultSlug = "al-hikmah"

// Env satu lingkungan tes: skema Postgres sendiri (migrasi penuh), Deps, dan Router.
type Env struct {
	T      *testing.T
	Pool   *pgxpool.Pool
	Deps   *app.Deps
	Router http.Handler
	OrgID  uuid.UUID     // org default (slug al-hikmah, modul masjid aktif)
	Mail   *MailRecorder // penampung email; terpasang hanya bila WithMail/WithSignup
}

// Option mengubah konfigurasi tes.
type Option func(*config.Config)

// WithTrustedProxy mengatur TRUSTED_PROXY.
func WithTrustedProxy(v string) Option { return func(c *config.Config) { c.TrustedProxy = v } }

// WithCookieSecure mengatur COOKIE_SECURE.
func WithCookieSecure(v bool) Option { return func(c *config.Config) { c.CookieSecure = v } }

// WithBaseDomain mengatur BASE_DOMAIN (mode satu organisasi per subdomain).
func WithBaseDomain(v string) Option { return func(c *config.Config) { c.BaseDomain = v } }

// WithMail mengaktifkan email keluar (ditampung Env.Mail, tidak pernah dikirim).
func WithMail() Option {
	return func(c *config.Config) { c.ResendAPIKey, c.MailFrom = "test-key", "no-reply@test.local" }
}

// WithSignup mengaktifkan pendaftaran mandiri (sekaligus email). Pakai bersama WithBaseDomain.
func WithSignup(origin string) Option {
	return func(c *config.Config) {
		c.SignupOrigin = origin
		WithMail()(c)
	}
}

// WithPlatformSecret mengaktifkan API platform.
func WithPlatformSecret(v string) Option { return func(c *config.Config) { c.PlatformAPISecret = v } }

// MailRecorder mail.Sender tiruan. Fail diisi = Send gagal dan tidak dicatat.
type MailRecorder struct {
	mu   sync.Mutex
	Sent []mail.Message
	Fail error
}

// Send mencatat pesan; aman dipanggil dari beberapa goroutine.
func (r *MailRecorder) Send(_ context.Context, m mail.Message) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.Fail != nil {
		return r.Fail
	}
	r.Sent = append(r.Sent, m)
	return nil
}

var (
	hashOnce sync.Once
	hashVal  string
)

// passwordHash hash Argon2id "Password123!" dihitung sekali (mahal) dan dipakai ulang.
func passwordHash(t *testing.T) string {
	hashOnce.Do(func() { hashVal, _ = auth.Hash(Password) })
	require.NotEmpty(t, hashVal)
	return hashVal
}

func migrationFiles(t *testing.T) []string {
	_, file, _, _ := runtime.Caller(0)
	dir := filepath.Join(filepath.Dir(file), "../../../../../packages/db/migrations")
	files, err := filepath.Glob(filepath.Join(dir, "*.up.sql"))
	require.NoError(t, err)
	require.NotEmpty(t, files)
	sort.Strings(files)
	return files
}

// NewTestEnv membuat skema baru di TEST_DATABASE_URL, menjalankan semua migrasi di dalamnya,
// dan merakit router sungguhan. Skema dihapus saat tes selesai (aman dijalankan paralel antar paket).
func NewTestEnv(t *testing.T, opts ...Option) *Env {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Fatal("TEST_DATABASE_URL kosong (jalankan lewat `make test-api`)")
	}
	ctx := context.Background()
	schema := "t_" + strings.ReplaceAll(uuid.NewString(), "-", "")

	admin, err := pgx.Connect(ctx, url)
	require.NoError(t, err)
	_, err = admin.Exec(ctx, "CREATE SCHEMA "+schema)
	require.NoError(t, err)
	// Migrasi memakai nama tak berkualifikasi: search_path = skema tes, lalu public (ekstensi citext dll).
	_, err = admin.Exec(ctx, fmt.Sprintf("SET search_path = %s, public", schema))
	require.NoError(t, err)
	for _, f := range migrationFiles(t) {
		b, err := os.ReadFile(f)
		require.NoError(t, err)
		_, err = admin.Exec(ctx, string(b))
		require.NoError(t, err, f)
	}
	require.NoError(t, admin.Close(ctx))

	cfg, err := pgxpool.ParseConfig(url)
	require.NoError(t, err)
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	cfg.MaxConns = 8
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	require.NoError(t, err)
	t.Cleanup(func() {
		pool.Close()
		c, err := pgx.Connect(ctx, url)
		if err == nil {
			_, _ = c.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE")
			_ = c.Close(ctx)
		}
	})

	doc, err := spec.Load()
	require.NoError(t, err)
	conf := config.Config{AppEnv: "test", JWTSecret: "test-secret-test-secret-test-secret", StorageDir: t.TempDir(),
		ChromeBin: os.Getenv("CHROME_BIN"), DefaultOrgSlug: DefaultSlug, Version: "test",
		SignupDailyLimit: 50}
	for _, o := range opts {
		o(&conf)
	}
	d, err := app.NewDeps(conf, pool, zerolog.Nop(), doc)
	require.NoError(t, err)
	rec := &MailRecorder{}
	if d.Mail != nil {
		d.Mail.Sender = rec // sebelum router: modul boleh menyimpan d.Mail saat Register
	}
	router, err := server.NewRouter(d)
	require.NoError(t, err)

	e := &Env{T: t, Pool: pool, Deps: d, Router: router, Mail: rec}
	e.OrgID = e.CreateOrg(DefaultSlug, "masjid")
	return e
}

// CreateOrg membuat organisasi + pengaturan default dengan modul yang diberikan aktif.
func (e *Env) CreateOrg(slug string, modules ...string) uuid.UUID {
	e.T.Helper()
	ctx := context.Background()
	o, err := e.Deps.Q.CreateOrganization(ctx, db.CreateOrganizationParams{Name: "Org " + slug, ShortName: strings.ToUpper(slug[:3]), Slug: slug, Kind: "masjid"})
	require.NoError(e.T, err)
	if modules == nil {
		modules = []string{}
	}
	require.NoError(e.T, e.Deps.Q.EnsureOrgSettings(ctx, db.EnsureOrgSettingsParams{OrgID: o.ID, EnabledModules: modules}))
	return o.ID
}

// User user tes beserta kredensialnya.
type User struct {
	ID       uuid.UUID
	OrgID    uuid.UUID
	Email    string
	Password string
	Role     string
}

// CreateUser membuat user di org default dengan role tertentu (sandi Password).
func (e *Env) CreateUser(role string) User { return e.CreateUserIn(e.OrgID, role) }

// CreateUserIn membuat user di org tertentu.
func (e *Env) CreateUserIn(orgID uuid.UUID, role string) User {
	e.T.Helper()
	email := fmt.Sprintf("%s-%s@test.local", role, uuid.NewString()[:8])
	u, err := e.Deps.Q.CreateUser(context.Background(), db.CreateUserParams{OrgID: orgID, Email: email,
		PasswordHash: passwordHash(e.T), FullName: "Tes " + role, Role: role})
	require.NoError(e.T, err)
	return User{ID: u.ID, OrgID: orgID, Email: email, Password: Password, Role: role}
}
