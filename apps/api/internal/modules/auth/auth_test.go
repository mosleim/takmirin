package auth_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

type meBody struct {
	Data struct {
		User struct {
			Email string `json:"email"`
			Role  string `json:"role"`
		} `json:"user"`
		Permissions    []string `json:"permissions"`
		EnabledModules []string `json:"enabled_modules"`
		Org            struct {
			Slug string `json:"slug"`
		} `json:"org"`
	} `json:"data"`
}

func TestLoginMeRefreshLogout(t *testing.T) {
	env := testutil.NewTestEnv(t)
	u := env.CreateUser("sekretaris")
	c := env.NewClient()

	require.Equal(t, 200, c.GET("/auth/csrf").Code)
	require.NotEmpty(t, c.Cookie("csrf_token"))

	resp := c.Login(u.Email, u.Password)
	var me meBody
	resp.JSON(t, &me)
	require.Equal(t, "sekretaris", me.Data.User.Role)
	require.Contains(t, me.Data.Permissions, "letters_out:review")
	require.NotContains(t, me.Data.Permissions, "users:manage")
	require.Equal(t, []string{"masjid"}, me.Data.EnabledModules)
	require.Equal(t, "al-hikmah", me.Data.Org.Slug)

	r := c.GET("/auth/me")
	require.Equal(t, 200, r.Code)
	me = meBody{}
	r.JSON(t, &me)
	require.Equal(t, u.Email, me.Data.User.Email)

	old := c.Cookie("refresh_token")
	require.Equal(t, 200, c.POST("/auth/refresh", nil).Code)
	require.NotEqual(t, old, c.Cookie("refresh_token"))
	require.Equal(t, 200, c.GET("/auth/me").Code)

	require.Equal(t, 204, c.POST("/auth/logout", nil).Code)
	require.Empty(t, c.Cookie("access_token"))
	testutil.AssertProblem(t, c.GET("/auth/me"), 401, "UNAUTHENTICATED")
	c.GET("/auth/csrf")
	testutil.AssertProblem(t, c.POST("/auth/refresh", nil), 401, "UNAUTHENTICATED")
}

func TestRefreshReuseRevokesFamily(t *testing.T) {
	env := testutil.NewTestEnv(t)
	u := env.CreateUser("ketua")
	c := env.NewClient()
	c.Login(u.Email, u.Password)
	stale := c.Cookie("refresh_token")

	require.Equal(t, 200, c.POST("/auth/refresh", nil).Code)
	fresh := c.Cookie("refresh_token")

	// pemakaian ulang token lama -> 401 dan seluruh family dicabut
	c.SetCookie("refresh_token", stale)
	testutil.AssertProblem(t, c.POST("/auth/refresh", nil), 401, "UNAUTHENTICATED")
	c.GET("/auth/csrf") // 401 menghapus cookie sesi termasuk csrf
	c.SetCookie("refresh_token", fresh)
	testutil.AssertProblem(t, c.POST("/auth/refresh", nil), 401, "UNAUTHENTICATED")

	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM audit_logs WHERE org_id=$1 AND entity_type='session'`, env.OrgID).Scan(&n))
	require.GreaterOrEqual(t, n, 1)
}

func TestLoginFailuresUniformAndRateLimited(t *testing.T) {
	env := testutil.NewTestEnv(t)
	u := env.CreateUser("anggota")
	c := env.NewClient()

	bad := c.POST("/auth/login", map[string]string{"email": u.Email, "password": "salah-salah"})
	testutil.AssertProblem(t, bad, 401, "UNAUTHENTICATED")
	unknown := c.POST("/auth/login", map[string]string{"email": "nobody@test.local", "password": "salah-salah"})
	testutil.AssertProblem(t, unknown, 401, "UNAUTHENTICATED")
	var a, b struct{ Detail string }
	bad.JSON(t, &a)
	unknown.JSON(t, &b)
	require.Equal(t, a.Detail, b.Detail)

	for i := 0; i < 4; i++ {
		testutil.AssertProblem(t, c.POST("/auth/login", map[string]string{"email": u.Email, "password": "salah-salah"}), 401, "UNAUTHENTICATED")
	}
	// percobaan ke-6 -> 429, bahkan dengan sandi benar
	testutil.AssertProblem(t, c.POST("/auth/login", map[string]string{"email": u.Email, "password": u.Password}), 429, "RATE_LIMITED")
}

func TestInactiveUserCannotLogin(t *testing.T) {
	env := testutil.NewTestEnv(t)
	u := env.CreateUser("anggota")
	_, err := env.Pool.Exec(context.Background(), `UPDATE users SET is_active=false WHERE id=$1`, u.ID)
	require.NoError(t, err)
	testutil.AssertProblem(t, env.NewClient().POST("/auth/login", map[string]string{"email": u.Email, "password": u.Password}), 401, "UNAUTHENTICATED")
}

func TestCSRFRequired(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("ketua")
	// hapus header otomatis: kirim request tanpa X-CSRF-Token lewat cookie csrf yang tidak cocok
	c.SetCookie("csrf_token", "")
	testutil.AssertProblem(t, c.POST("/auth/logout", nil), 403, "FORBIDDEN")
}

func TestCookieFlags(t *testing.T) {
	for _, secure := range []bool{false, true} {
		env := testutil.NewTestEnv(t, testutil.WithCookieSecure(secure))
		u := env.CreateUser("ketua")
		resp := env.NewClient().POST("/auth/login", map[string]string{"email": u.Email, "password": u.Password})
		require.Equal(t, 200, resp.Code)
		acc, ref, csrf := resp.Cookie("access_token"), resp.Cookie("refresh_token"), resp.Cookie("csrf_token")
		require.NotNil(t, acc)
		require.NotNil(t, ref)
		require.NotNil(t, csrf)
		require.True(t, acc.HttpOnly)
		require.True(t, ref.HttpOnly)
		require.False(t, csrf.HttpOnly)
		require.Equal(t, "/api/v1/auth", ref.Path)
		require.Equal(t, "/", acc.Path)
		for _, c := range []*http.Cookie{acc, ref, csrf} {
			require.Equal(t, http.SameSiteLaxMode, c.SameSite)
			require.Equal(t, secure, c.Secure)
		}
		require.Equal(t, 15*60, acc.MaxAge)
		require.Equal(t, 30*24*3600, ref.MaxAge)
	}
}

func TestChangePassword(t *testing.T) {
	env := testutil.NewTestEnv(t)
	u := env.CreateUser("bendahara")
	c1, c2 := env.NewClient(), env.NewClient()
	c1.Login(u.Email, u.Password)
	c2.Login(u.Email, u.Password)

	testutil.AssertProblem(t, c1.POST("/auth/change-password", map[string]string{"current_password": "salah", "new_password": "BaruBaru123"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c1.POST("/auth/change-password", map[string]string{"current_password": u.Password, "new_password": "pendek"}), 422, "VALIDATION_ERROR")
	require.Equal(t, 204, c1.POST("/auth/change-password", map[string]string{"current_password": u.Password, "new_password": "BaruBaru123"}).Code)

	require.Equal(t, 200, c1.POST("/auth/refresh", nil).Code, "sesi saat ini tetap hidup")
	testutil.AssertProblem(t, c2.POST("/auth/refresh", nil), 401, "UNAUTHENTICATED")
	require.Equal(t, 200, env.NewClient().POST("/auth/login", map[string]string{"email": u.Email, "password": "BaruBaru123"}).Code)
}

func TestRateLimitNotBypassedBySpoofedForwardedFor(t *testing.T) {
	env := testutil.NewTestEnv(t) // TRUSTED_PROXY kosong: XFF diabaikan
	u := env.CreateUser("anggota")
	c := env.NewClient()
	for i := 0; i < 5; i++ {
		c.Header.Set("X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i+1))
		c.Header.Set("X-Real-IP", fmt.Sprintf("203.0.113.%d", i+50))
		testutil.AssertProblem(t, c.POST("/auth/login", map[string]string{"email": u.Email, "password": "salah-salah"}), 401, "UNAUTHENTICATED")
	}
	for i := 5; i < 8; i++ {
		c.Header.Set("X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i+1))
		testutil.AssertProblem(t, c.POST("/auth/login", map[string]string{"email": u.Email, "password": "salah-salah"}), 429, "RATE_LIMITED")
	}
}

func TestForwardedForHonoredOnlyFromTrustedProxy(t *testing.T) {
	env := testutil.NewTestEnv(t, testutil.WithTrustedProxy("192.0.2.0/24"))
	u := env.CreateUser("anggota")
	c := env.NewClient() // peer 192.0.2.1 = proxy tepercaya
	for i := 0; i < 5; i++ {
		c.Header.Set("X-Forwarded-For", "198.51.100.7")
		testutil.AssertProblem(t, c.POST("/auth/login", map[string]string{"email": u.Email, "password": "salah-salah"}), 401, "UNAUTHENTICATED")
	}
	c.Header.Set("X-Forwarded-For", "198.51.100.7")
	testutil.AssertProblem(t, c.POST("/auth/login", map[string]string{"email": u.Email, "password": u.Password}), 429, "RATE_LIMITED")
	// klien berbeda di belakang proxy yang sama tidak terkena batas
	c.Header.Set("X-Forwarded-For", "198.51.100.8")
	require.Equal(t, 200, c.POST("/auth/login", map[string]string{"email": u.Email, "password": u.Password}).Code)
}

func TestMeCarriesOrganizationAccess(t *testing.T) {
	e := testutil.NewTestEnv(t)
	c, _ := e.LoginAs("anggota")
	res := c.GET("/auth/me")
	require.Equal(t, 200, res.Code, res.Body.String())
	require.Contains(t, res.Body.String(), `"access":{"level":"full","pay_url":"","until":null}`)

	_, err := e.Pool.Exec(context.Background(), `UPDATE organizations SET access = 'warning',
		access_until = '2027-01-10T00:00:00Z', access_pay_url = 'https://takmirin.test/bayar' WHERE id = $1`, e.OrgID)
	require.NoError(t, err)
	var body struct {
		Data struct {
			Access struct {
				Level, Until string
				PayURL       string `json:"pay_url"`
			}
		}
	}
	c.GET("/auth/me").JSON(t, &body)
	require.Equal(t, "warning", body.Data.Access.Level)
	require.Equal(t, "https://takmirin.test/bayar", body.Data.Access.PayURL)
	require.NotEmpty(t, body.Data.Access.Until)
}
