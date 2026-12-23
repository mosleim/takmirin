package tenant_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/testutil"
)

const (
	base        = "induk.test"
	hostA       = testutil.DefaultSlug + "." + base
	hostB       = "org-b." + base
	hostUnknown = "tidakada." + base
)

type fixture struct {
	*testutil.Env
	userA, userB testutil.User
}

func setup(t *testing.T) fixture {
	t.Helper()
	e := testutil.NewTestEnv(t, testutil.WithBaseDomain(base))
	orgB := e.CreateOrg("org-b", "masjid")
	return fixture{Env: e, userA: e.CreateUser("super_admin"), userB: e.CreateUserIn(orgB, "super_admin")}
}

func (f fixture) client(host string) *testutil.Client {
	c := f.NewClient()
	c.Host = host
	return c
}

func (f fixture) loggedIn(host string, u testutil.User) *testutil.Client {
	c := f.client(host)
	c.Login(u.Email, u.Password)
	return c
}

func creds(u testutil.User) map[string]string {
	return map[string]string{"email": u.Email, "password": u.Password}
}

func orgSlugOf(t *testing.T, resp *testutil.Response) string {
	t.Helper()
	require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
	var b struct {
		Data struct {
			OrgSlug string `json:"org_slug"`
			Org     struct {
				Slug string `json:"slug"`
			} `json:"org"`
		} `json:"data"`
	}
	resp.JSON(t, &b)
	return b.Data.OrgSlug + b.Data.Org.Slug
}

func TestLoginPerHost(t *testing.T) {
	f := setup(t)

	a := f.loggedIn(hostA, f.userA)
	require.Equal(t, testutil.DefaultSlug, orgSlugOf(t, a.GET("/auth/me")))
	b := f.loggedIn(hostB, f.userB)
	require.Equal(t, "org-b", orgSlugOf(t, b.GET("/auth/me")))
	// Huruf besar, port, dan titik akhir tetap dikenali.
	f.loggedIn("Org-B.Induk.Test:443.", f.userB)

	testutil.AssertProblem(t, f.client(hostB).POST("/auth/login", creds(f.userA)), http.StatusUnauthorized, "UNAUTHENTICATED")
	for _, host := range []string{hostUnknown, base, "a.org-b." + base, "org-b.lain.test"} {
		testutil.AssertProblem(t, f.client(host).POST("/auth/login", creds(f.userA)), http.StatusNotFound, "ORG_NOT_FOUND")
		testutil.AssertProblem(t, f.client(host).GET("/auth/me"), http.StatusNotFound, "ORG_NOT_FOUND")
	}
}

func TestLoginRateLimitPerOrg(t *testing.T) {
	f := setup(t)
	bad := map[string]string{"email": f.userA.Email, "password": "salah-sekali"}
	b := f.client(hostB)
	for range 5 {
		testutil.AssertProblem(t, b.POST("/auth/login", bad), http.StatusUnauthorized, "UNAUTHENTICATED")
	}
	testutil.AssertProblem(t, b.POST("/auth/login", bad), http.StatusTooManyRequests, "RATE_LIMITED")
	// Kegagalan di organisasi B tidak mengunci email yang sama di organisasi A.
	f.loggedIn(hostA, f.userA)
}

func TestSessionBoundToHost(t *testing.T) {
	f := setup(t)
	c := f.loggedIn(hostA, f.userA)
	jar := map[string]string{}
	for _, n := range []string{auth.CookieAccess, auth.CookieRefresh, auth.CookieCSRF} {
		jar[n] = c.Cookie(n)
	}
	restore := func() {
		for n, v := range jar {
			c.SetCookie(n, v)
		}
	}
	liveTokens := func() (n int) {
		require.NoError(t, f.Pool.QueryRow(context.Background(),
			"SELECT count(*) FROM refresh_tokens WHERE revoked_at IS NULL AND org_id = $1", f.userA.OrgID).Scan(&n))
		return n
	}

	for _, host := range []string{hostB, hostUnknown} {
		c.Host = host
		if host == hostB {
			testutil.AssertProblem(t, c.GET("/auth/me"), http.StatusUnauthorized, "UNAUTHENTICATED")
			testutil.AssertProblem(t, c.POST("/auth/refresh", nil), http.StatusUnauthorized, "UNAUTHENTICATED")
		} else {
			testutil.AssertProblem(t, c.GET("/auth/me"), http.StatusNotFound, "ORG_NOT_FOUND")
			testutil.AssertProblem(t, c.POST("/auth/refresh", nil), http.StatusNotFound, "ORG_NOT_FOUND")
		}
		restore() // jar tes tidak per-host; 401 di atas mengosongkannya
		require.Equal(t, 1, liveTokens(), "token organisasi A tidak boleh dirotasi atau dicabut lewat %s", host)
	}

	c.Host = hostA
	require.Equal(t, http.StatusOK, c.GET("/auth/me").Code)
	require.Equal(t, http.StatusOK, c.POST("/auth/refresh", nil).Code)

	// Token lama (sudah dirotasi) dari host lain tidak mencabut sesi organisasi A.
	restore()
	c.Host = hostB
	testutil.AssertProblem(t, c.POST("/auth/refresh", nil), http.StatusUnauthorized, "UNAUTHENTICATED")
	require.Equal(t, 1, liveTokens())
}

func TestPublicBoundToHost(t *testing.T) {
	f := setup(t)
	a, b := f.client(hostA), f.client(hostB)

	require.Equal(t, testutil.DefaultSlug, orgSlugOf(t, a.GET("/public/default-site")))
	require.Equal(t, "org-b", orgSlugOf(t, b.GET("/public/default-site")))
	require.Equal(t, "org-b", orgSlugOf(t, b.GET("/public/org-b/site")))
	for _, p := range []string{"site", "pages/profil", "org-chart", "masjid/schedules", "masjid/kajian", "masjid/cash"} {
		testutil.AssertProblem(t, a.GET("/public/org-b/"+p), http.StatusNotFound, "NOT_FOUND")
		testutil.AssertProblem(t, f.client(hostUnknown).GET("/public/org-b/"+p), http.StatusNotFound, "ORG_NOT_FOUND")
	}
	testutil.AssertProblem(t, f.client(hostUnknown).GET("/public/default-site"), http.StatusNotFound, "ORG_NOT_FOUND")
}

func TestHealthAnyHost(t *testing.T) {
	f := setup(t)
	for _, host := range []string{"127.0.0.1:8080", base, hostUnknown, hostB} {
		require.Equal(t, http.StatusOK, f.client(host).GET("/health").Code, host)
	}
}

func TestForwardedHostIgnored(t *testing.T) {
	f := setup(t)
	b := f.client(hostB)
	b.Header.Set("X-Forwarded-Host", hostA)
	require.Equal(t, "org-b", orgSlugOf(t, b.GET("/public/default-site")))
}

func TestDisabledOrg(t *testing.T) {
	f := setup(t)
	b := f.loggedIn(hostB, f.userB)
	_, err := f.Pool.Exec(context.Background(), "UPDATE organizations SET deleted_at = now() WHERE slug = 'org-b'")
	require.NoError(t, err)

	testutil.AssertProblem(t, b.GET("/auth/me"), http.StatusNotFound, "ORG_NOT_FOUND")
	testutil.AssertProblem(t, b.POST("/auth/refresh", nil), http.StatusNotFound, "ORG_NOT_FOUND")
	testutil.AssertProblem(t, f.client(hostB).POST("/auth/login", creds(f.userB)), http.StatusNotFound, "ORG_NOT_FOUND")
}
