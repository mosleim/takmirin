package orgadmin_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/donors"
	"github.com/takmirin/api/internal/modules/schedule"
	"github.com/takmirin/api/internal/platform/orgadmin"
	"github.com/takmirin/api/internal/platform/testutil"
)

func count(t *testing.T, env *testutil.Env, q string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), q, args...).Scan(&n))
	return n
}

func slugs(t *testing.T, env *testutil.Env) []string {
	t.Helper()
	orgs, err := orgadmin.List(context.Background(), env.Deps.Q)
	require.NoError(t, err)
	out := []string{}
	for _, o := range orgs {
		out = append(out, o.Slug)
	}
	return out
}

func TestDisableHidesOrgAndAudits(t *testing.T) {
	env := testutil.NewTestEnv(t)
	orgB := env.CreateOrg("org-b", "masjid")
	require.ElementsMatch(t, []string{testutil.DefaultSlug, "org-b"}, slugs(t, env))

	require.NoError(t, orgadmin.Disable(context.Background(), env.Pool, "org-b"))

	require.Equal(t, []string{testutil.DefaultSlug}, slugs(t, env))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs
		WHERE org_id = $1 AND entity_type = 'organization' AND entity_id = $1 AND action = 'delete' AND actor_user_id IS NULL`, orgB))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM organizations WHERE id = $1 AND deleted_at IS NULL`, env.OrgID))
}

func TestDisableUnknownOrAlreadyDisabledSlug(t *testing.T) {
	env := testutil.NewTestEnv(t)
	ctx := context.Background()
	require.ErrorContains(t, orgadmin.Disable(ctx, env.Pool, "tidak-ada"), "tidak-ada")

	env.CreateOrg("org-b")
	require.NoError(t, orgadmin.Disable(ctx, env.Pool, "org-b"))
	require.ErrorContains(t, orgadmin.Disable(ctx, env.Pool, "org-b"), "org-b")
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type = 'organization'`), "gagal tidak boleh menambah audit")
}

// seedDue mengisi satu jadwal besok (petugas ber-akun), satu donasi rutin jatuh tempo, dan satu bendahara.
func seedDue(t *testing.T, env *testutil.Env, orgID uuid.UUID, now time.Time) {
	t.Helper()
	ctx := context.Background()
	m, err := env.Deps.Q.CreateMember(ctx, db.CreateMemberParams{OrgID: orgID, FullName: "Petugas", Status: "active"})
	require.NoError(t, err)
	u := env.CreateUserIn(orgID, "bendahara")
	_, err = env.Pool.Exec(ctx, `UPDATE users SET member_id = $1 WHERE id = $2`, m.ID, u.ID)
	require.NoError(t, err)

	starts := now.Add(20 * time.Hour) // besok siang waktu lokal
	_, err = env.Pool.Exec(ctx, `INSERT INTO masjid_schedules (org_id, starts_at, ends_at, kind, prayer, member_id)
		VALUES ($1, $2, $3, 'imam', 'dzuhur', $4)`, orgID, starts, starts.Add(30*time.Minute), m.ID)
	require.NoError(t, err)

	var donor uuid.UUID
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO masjid_donors (org_id, name) VALUES ($1, 'Donatur') RETURNING id`, orgID).Scan(&donor))
	_, err = env.Pool.Exec(ctx, `INSERT INTO masjid_donation_plans (org_id, donor_id, amount, frequency, day_of_month, start_on)
		VALUES ($1, $2, 50000, 'monthly', $3, $4)`, orgID, donor, now.Day(), now.AddDate(0, 0, -1))
	require.NoError(t, err)
}

func TestWorkerJobsSkipDisabledOrg(t *testing.T) {
	env := testutil.NewTestEnv(t)
	ctx := context.Background()
	orgB := env.CreateOrg("org-b", "masjid")
	now := time.Date(2030, 6, 10, 10, 0, 0, 0, time.UTC) // 17.00 WIB
	seedDue(t, env, env.OrgID, now)
	seedDue(t, env, orgB, now)
	require.NoError(t, orgadmin.Disable(ctx, env.Pool, "org-b"))

	require.NoError(t, schedule.H1Job(env.Deps).Run(ctx, now))
	require.NoError(t, donors.PlansJob(env.Deps).Run(ctx, now))

	// al-hikmah sebagai pembanding: data yang sama memang diproses.
	for orgID, want := range map[uuid.UUID]int{env.OrgID: 1, orgB: 0} {
		require.Equal(t, want, count(t, env, `SELECT count(*) FROM notifications WHERE org_id = $1 AND type = 'schedule_h1'`, orgID))
		require.Equal(t, want, count(t, env, `SELECT count(*) FROM notifications WHERE org_id = $1 AND type = 'donation_plans'`, orgID))
		require.Equal(t, want, count(t, env, `SELECT count(*) FROM masjid_donations WHERE org_id = $1`, orgID))
	}
}
