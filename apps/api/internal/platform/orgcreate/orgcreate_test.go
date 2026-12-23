package orgcreate_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/orgcreate"
	"github.com/takmirin/api/internal/platform/testutil"
)

func params(slug, kind string) orgcreate.Params {
	return orgcreate.Params{Name: "Org Baru", Slug: slug, Kind: kind, Email: "admin@contoh.test",
		FullName: "Pendaftar", PasswordHash: "hash-uji", AuditSummary: "lewat uji"}
}

func count(t *testing.T, e *testutil.Env, sql string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, e.Pool.QueryRow(context.Background(), sql, args...).Scan(&n))
	return n
}

func create(t *testing.T, e *testutil.Env, p orgcreate.Params) (db.Organization, db.User) {
	t.Helper()
	ctx := context.Background()
	tx, err := e.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	org, u, err := orgcreate.Create(ctx, tx, e.Deps.Q, p)
	require.NoError(t, err)
	require.NoError(t, tx.Commit(ctx))
	return org, u
}

func modules(t *testing.T, e *testutil.Env, orgID uuid.UUID) []string {
	t.Helper()
	var mods []string
	require.NoError(t, e.Pool.QueryRow(context.Background(),
		`SELECT enabled_modules FROM organization_settings WHERE org_id = $1`, orgID).Scan(&mods))
	return mods
}

func TestCreate_OrgSettingsAdminAndAudit(t *testing.T) {
	e := testutil.NewTestEnv(t)
	org, u := create(t, e, params("masjid-baru", "masjid"))

	require.Equal(t, "Org Baru", org.Name)
	require.Equal(t, "masjid-baru", org.Slug)
	require.Equal(t, "masjid", org.Kind)
	require.Equal(t, []string{"masjid"}, modules(t, e, org.ID))
	require.Equal(t, org.ID, u.OrgID)
	require.Equal(t, "super_admin", u.Role)
	require.Equal(t, "admin@contoh.test", u.Email)
	require.Equal(t, "Pendaftar", u.FullName)
	require.Equal(t, "hash-uji", u.PasswordHash)

	require.Equal(t, 2, count(t, e, `SELECT count(*) FROM audit_logs WHERE org_id = $1`, org.ID))
	require.Equal(t, 1, count(t, e, `SELECT count(*) FROM audit_logs WHERE org_id = $1 AND action = 'create'
		AND entity_type = 'organization' AND entity_id = $1 AND summary = 'Organisasi dibuat lewat uji'`, org.ID))
	require.Equal(t, 1, count(t, e, `SELECT count(*) FROM audit_logs WHERE org_id = $1 AND action = 'create'
		AND entity_type = 'user' AND entity_id = $2 AND summary = 'super_admin pertama dibuat lewat uji'
		AND changes->>'email' = 'admin@contoh.test' AND changes->>'role' = 'super_admin'`, org.ID, u.ID))
	require.Zero(t, count(t, e, `SELECT count(*) FROM audit_logs WHERE changes::text LIKE '%hash-uji%'`))
}

func TestCreate_UmumWithoutModules(t *testing.T) {
	e := testutil.NewTestEnv(t)
	org, _ := create(t, e, params("ormas-baru", "umum"))
	require.Empty(t, modules(t, e, org.ID))
}

func TestCreate_DuplicateSlug(t *testing.T) {
	e := testutil.NewTestEnv(t)
	ctx := context.Background()
	tx, err := e.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()

	_, _, err = orgcreate.Create(ctx, tx, e.Deps.Q, params(testutil.DefaultSlug, "masjid"))
	var pg *pgconn.PgError
	require.ErrorAs(t, err, &pg)
	require.Equal(t, "23505", pg.Code)
}

func TestCreate_DoesNotCommit(t *testing.T) {
	e := testutil.NewTestEnv(t)
	ctx := context.Background()
	tx, err := e.Pool.Begin(ctx)
	require.NoError(t, err)
	org, _, err := orgcreate.Create(ctx, tx, e.Deps.Q, params("batal", "masjid"))
	require.NoError(t, err)
	require.NoError(t, tx.Rollback(ctx))

	require.Zero(t, count(t, e, `SELECT count(*) FROM organizations WHERE id = $1`, org.ID))
	require.Zero(t, count(t, e, `SELECT count(*) FROM users WHERE org_id = $1`, org.ID))
	require.Zero(t, count(t, e, `SELECT count(*) FROM audit_logs WHERE org_id = $1`, org.ID))
}

// Sesi pemanggil tidak boleh mengalihkan audit ke organisasi atau pelaku lain.
func TestCreate_IgnoresCallerClaims(t *testing.T) {
	e := testutil.NewTestEnv(t)
	caller := e.CreateUser("super_admin")
	ctx := auth.WithClaims(context.Background(), auth.Claims{UserID: caller.ID, OrgID: e.OrgID, Role: caller.Role})
	tx, err := e.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()

	org, _, err := orgcreate.Create(ctx, tx, e.Deps.Q, params("masjid-baru", "masjid"))
	require.NoError(t, err)
	other, err := e.Deps.Q.WithTx(tx).CreateOrganization(ctx, db.CreateOrganizationParams{Name: "Tanpa Admin", Slug: "tanpa-admin", Kind: "umum"})
	require.NoError(t, err)
	_, err = orgcreate.AddAdmin(ctx, tx, e.Deps.Q, other, params("tanpa-admin", "umum"))
	require.NoError(t, err)
	require.NoError(t, tx.Commit(ctx))

	require.Equal(t, 2, count(t, e, `SELECT count(*) FROM audit_logs WHERE org_id = $1 AND actor_user_id IS NULL`, org.ID))
	require.Equal(t, 1, count(t, e, `SELECT count(*) FROM audit_logs WHERE org_id = $1 AND actor_user_id IS NULL`, other.ID))
	require.Zero(t, count(t, e, `SELECT count(*) FROM audit_logs WHERE org_id = $1`, e.OrgID))
}
