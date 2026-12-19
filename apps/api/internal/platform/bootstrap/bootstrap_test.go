package bootstrap_test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/bootstrap"
	"github.com/takmirin/api/internal/platform/testutil"
)

func params() bootstrap.Params {
	return bootstrap.Params{OrgName: "Org Uji", OrgSlug: testutil.DefaultSlug, Email: "admin@contoh.test", Password: "sandi-panjang-123"}
}

func TestRun_CreatesFirstAdminOnce(t *testing.T) {
	e := testutil.NewTestEnv(t)
	ctx := context.Background()

	created, err := bootstrap.Run(ctx, e.Pool, params())
	require.NoError(t, err)
	require.True(t, created)

	var role, hash string
	require.NoError(t, e.Pool.QueryRow(ctx, `SELECT role, password_hash FROM users WHERE email = 'admin@contoh.test'`).Scan(&role, &hash))
	require.Equal(t, "super_admin", role)
	ok, err := auth.Verify("sandi-panjang-123", hash)
	require.NoError(t, err)
	require.True(t, ok)

	var audits int
	require.NoError(t, e.Pool.QueryRow(ctx, `SELECT count(*) FROM audit_logs WHERE entity_type = 'user' AND summary LIKE '%bootstrap%'`).Scan(&audits))
	require.Equal(t, 1, audits)
	var leaked int
	require.NoError(t, e.Pool.QueryRow(ctx, `SELECT count(*) FROM audit_logs WHERE changes::text LIKE '%sandi-panjang%'`).Scan(&leaked))
	require.Zero(t, leaked)

	created, err = bootstrap.Run(ctx, e.Pool, params())
	require.NoError(t, err)
	require.False(t, created, "kedua kali harus no-op")
}

func TestRun_NewOrgWhenSlugMissing(t *testing.T) {
	e := testutil.NewTestEnv(t)
	p := params()
	p.OrgSlug = "baru-sekali"
	created, err := bootstrap.Run(context.Background(), e.Pool, p)
	require.NoError(t, err)
	require.True(t, created)
	var n int
	require.NoError(t, e.Pool.QueryRow(context.Background(), `SELECT count(*) FROM organizations WHERE slug = 'baru-sekali'`).Scan(&n))
	require.Equal(t, 1, n)
}

func TestRun_RejectsWeakInput(t *testing.T) {
	e := testutil.NewTestEnv(t)
	for name, mut := range map[string]func(*bootstrap.Params){
		"sandi pendek":    func(p *bootstrap.Params) { p.Password = "pendek" },
		"sandi GANTI":     func(p *bootstrap.Params) { p.Password = "GANTI-sandi-admin-ini" },
		"email salah":     func(p *bootstrap.Params) { p.Email = "bukan-email" },
		"nama org kosong": func(p *bootstrap.Params) { p.OrgName = " " },
		"slug salah":      func(p *bootstrap.Params) { p.OrgSlug = "A B" },
	} {
		p := params()
		mut(&p)
		created, err := bootstrap.Run(context.Background(), e.Pool, p)
		require.Error(t, err, name)
		require.False(t, created, name)
	}
}
