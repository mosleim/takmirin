package orgaccess_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

func setAccess(t *testing.T, e *testutil.Env, orgID uuid.UUID, access string) {
	t.Helper()
	_, err := e.Pool.Exec(context.Background(), `UPDATE organizations SET access = $2 WHERE id = $1`, orgID, access)
	require.NoError(t, err)
}

func member() map[string]any { return map[string]any{"full_name": "Anggota Baru"} }

func credentials(u testutil.User) map[string]string {
	return map[string]string{"email": u.Email, "password": u.Password}
}

func TestFullAndWarningAllowWrites(t *testing.T) {
	e := testutil.NewTestEnv(t)
	c, _ := e.LoginAs("super_admin")
	for _, level := range []string{"full", "warning"} {
		setAccess(t, e, e.OrgID, level)
		res := c.POST("/members", member())
		assert.Equal(t, http.StatusCreated, res.Code, "%s: %s", level, res.Body.String())
	}
}

func TestReadonlyRefusesWritesButKeepsReadingAndSession(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithMail())
	c, u := e.LoginAs("super_admin")
	setAccess(t, e, e.OrgID, "readonly")

	testutil.AssertProblem(t, c.POST("/members", member()), http.StatusForbidden, "ORG_READONLY")
	testutil.AssertProblem(t, c.PATCH("/organization", map[string]any{"name": "Nama Baru"}), http.StatusForbidden, "ORG_READONLY")

	for _, p := range []string{"/members", "/auth/me", "/public/" + testutil.DefaultSlug + "/site"} {
		res := c.GET(p)
		assert.Equal(t, http.StatusOK, res.Code, "%s: %s", p, res.Body.String())
	}
	res := c.POST("/auth/forgot-password", map[string]string{"email": u.Email})
	assert.Less(t, res.Code, 300, res.Body.String())
	res = c.POST("/auth/reset-password", map[string]any{"token": "tidak-ada-tidak-ada-tidak-ada-tidak-ada", "new_password": "Password456!"})
	assert.NotContains(t, res.Body.String(), "ORG_READONLY")
	res = c.POST("/auth/refresh", nil)
	assert.Less(t, res.Code, 300, res.Body.String())
	res = c.POST("/auth/change-password", map[string]string{"current_password": u.Password, "new_password": "Password456!"})
	assert.Less(t, res.Code, 300, res.Body.String())
	other := e.NewClient()
	res = other.POST("/auth/login", map[string]string{"email": u.Email, "password": "Password456!"})
	require.Equal(t, http.StatusOK, res.Code, res.Body.String())
	res = other.POST("/auth/logout", nil)
	assert.Less(t, res.Code, 300, res.Body.String())
}

func TestBlockedClosesLoginRunningSessionAndPublicSite(t *testing.T) {
	e := testutil.NewTestEnv(t)
	c, u := e.LoginAs("super_admin")
	setAccess(t, e, e.OrgID, "blocked")

	for _, p := range []string{"/auth/me", "/members", "/public/" + testutil.DefaultSlug + "/site",
		"/public/default-site", "/public/verify/TIDAKADA", "/public/files/" + uuid.NewString()} {
		testutil.AssertProblem(t, c.GET(p), http.StatusForbidden, "ORG_BLOCKED")
	}
	testutil.AssertProblem(t, e.NewClient().POST("/auth/login", credentials(u)), http.StatusForbidden, "ORG_BLOCKED")
	testutil.AssertProblem(t, c.POST("/auth/refresh", nil), http.StatusForbidden, "ORG_BLOCKED")

	for _, p := range []string{"/health", "/auth/csrf", "/auth/config"} {
		res := c.GET(p)
		assert.Less(t, res.Code, 300, "%s: %s", p, res.Body.String())
	}
	res := c.POST("/auth/logout", nil)
	assert.Less(t, res.Code, 300, res.Body.String())

	setAccess(t, e, e.OrgID, "full")
	e.NewClient().Login(u.Email, u.Password)
}

func TestSubdomainModeLimitsOnlyTheOrganizationConcerned(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithBaseDomain("takmirin.test"))
	otherID := e.CreateOrg("lain", "masjid")
	mine := e.CreateUser("super_admin")
	theirs := e.CreateUserIn(otherID, "super_admin")
	setAccess(t, e, otherID, "blocked")

	a := e.NewClient()
	a.Host = testutil.DefaultSlug + ".takmirin.test"
	a.Login(mine.Email, mine.Password)
	assert.Equal(t, http.StatusOK, a.GET("/members").Code)

	b := e.NewClient()
	b.Host = "lain.takmirin.test"
	testutil.AssertProblem(t, b.POST("/auth/login", credentials(theirs)), http.StatusForbidden, "ORG_BLOCKED")
	testutil.AssertProblem(t, b.GET("/public/lain/site"), http.StatusForbidden, "ORG_BLOCKED")
	testutil.AssertProblem(t, b.GET("/public/verify/TIDAKADA"), http.StatusForbidden, "ORG_BLOCKED")
}
