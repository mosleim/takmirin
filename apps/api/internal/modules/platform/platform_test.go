package platform_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

const secret = "rahasia-platform-0123456789abcdef"

func path(slug string) string { return "/platform/organizations/" + slug }

func client(e *testutil.Env, auth string) *testutil.Client {
	c := e.NewClient()
	if auth != "" {
		c.Header.Set("Authorization", auth)
	}
	return c
}

func TestGetOrganization(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithPlatformSecret(secret))
	res := client(e, "Bearer "+secret).Do(http.MethodGet, path(testutil.DefaultSlug), nil)
	require.Equal(t, http.StatusOK, res.Code, res.Body.String())
	var body struct {
		Data struct {
			ID, Slug, Name, Kind string
			CreatedAt            string `json:"created_at"`
		}
	}
	res.JSON(t, &body)
	assert.Equal(t, e.OrgID.String(), body.Data.ID)
	assert.Equal(t, testutil.DefaultSlug, body.Data.Slug)
	assert.Equal(t, "masjid", body.Data.Kind)
	assert.NotEmpty(t, body.Data.Name)
	assert.NotEmpty(t, body.Data.CreatedAt)
	assert.NotContains(t, res.Body.String(), "email")
	assert.NotContains(t, res.Body.String(), "phone")
}

func TestRejectsWrongSecret(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithPlatformSecret(secret))
	for _, auth := range []string{"", "Bearer salah", secret} {
		res := client(e, auth).Do(http.MethodGet, path(testutil.DefaultSlug), nil)
		assert.Equal(t, http.StatusUnauthorized, res.Code, "header %q", auth)
		assert.Contains(t, res.Body.String(), "UNAUTHENTICATED", "header %q", auth)
	}
}

func TestUnknownAndDeletedAre404(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithPlatformSecret(secret))
	c := client(e, "Bearer "+secret)
	assert.Equal(t, http.StatusNotFound, c.Do(http.MethodGet, path("tidak-ada"), nil).Code)

	id := e.CreateOrg("sudah-hapus")
	_, err := e.Pool.Exec(context.Background(), "UPDATE organizations SET deleted_at = now() WHERE id = $1", id)
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, c.Do(http.MethodGet, path("sudah-hapus"), nil).Code)
}

func TestDisabledWithoutSecret(t *testing.T) {
	e := testutil.NewTestEnv(t)
	for _, auth := range []string{"", "Bearer ", "Bearer " + secret} {
		res := client(e, auth).Do(http.MethodGet, path(testutil.DefaultSlug), nil)
		assert.Equal(t, http.StatusNotFound, res.Code, "header %q", auth)
	}
}

func TestWorksOnAnyHost(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithPlatformSecret(secret), testutil.WithBaseDomain("induk.test"))
	c := client(e, "Bearer "+secret)
	c.Host = "app:8080"
	res := c.Do(http.MethodGet, path(testutil.DefaultSlug), nil)
	assert.Equal(t, http.StatusOK, res.Code, res.Body.String())
}

const orgsPath = "/platform/organizations"

func exec(t *testing.T, e *testutil.Env, sql string, args ...any) {
	t.Helper()
	_, err := e.Pool.Exec(context.Background(), sql, args...)
	require.NoError(t, err)
}

func TestListOrganizations(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithPlatformSecret(secret))
	e.CreateUser("ketua")
	gone := e.CreateUser("anggota")
	exec(t, e, "UPDATE users SET deleted_at = now() WHERE id = $1", gone.ID)
	exec(t, e, "UPDATE organizations SET created_at = now() - interval '1 day' WHERE id = $1", e.OrgID)
	e.CreateOrg("paling-baru")
	deleted := e.CreateOrg("sudah-hapus")
	exec(t, e, "UPDATE organizations SET deleted_at = now() WHERE id = $1", deleted)

	var live int
	require.NoError(t, e.Pool.QueryRow(context.Background(),
		"SELECT count(*) FROM users WHERE org_id = $1 AND deleted_at IS NULL", e.OrgID).Scan(&live))

	res := client(e, "Bearer "+secret).Do(http.MethodGet, orgsPath, nil)
	require.Equal(t, http.StatusOK, res.Code, res.Body.String())
	var body struct {
		Data []struct {
			ID, Slug, Name, Kind string
			CreatedAt            string `json:"created_at"`
			UserCount            int    `json:"user_count"`
		}
		Meta struct{ Total int }
	}
	res.JSON(t, &body)
	require.Len(t, body.Data, 2)
	assert.Equal(t, 2, body.Meta.Total)
	assert.Equal(t, "paling-baru", body.Data[0].Slug)
	assert.Equal(t, 0, body.Data[0].UserCount)
	assert.Equal(t, testutil.DefaultSlug, body.Data[1].Slug)
	assert.Equal(t, e.OrgID.String(), body.Data[1].ID)
	assert.Equal(t, live, body.Data[1].UserCount)
	assert.NotEmpty(t, body.Data[1].CreatedAt)
	assert.NotContains(t, res.Body.String(), "email")
}

func TestListOrganizationUsers(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithPlatformSecret(secret))
	ketua := e.CreateUser("ketua")
	gone := e.CreateUser("anggota")
	exec(t, e, "UPDATE users SET deleted_at = now() WHERE id = $1", gone.ID)
	other := e.CreateUserIn(e.CreateOrg("organisasi-lain"), "ketua")

	res := client(e, "Bearer "+secret).Do(http.MethodGet, path(testutil.DefaultSlug)+"/users", nil)
	require.Equal(t, http.StatusOK, res.Code, res.Body.String())
	var body struct {
		Data []map[string]any
		Meta struct{ Total int }
	}
	res.JSON(t, &body)
	var found map[string]any
	for _, u := range body.Data {
		assert.NotEqual(t, gone.ID.String(), u["id"])
		assert.NotEqual(t, other.ID.String(), u["id"])
		if u["id"] == ketua.ID.String() {
			found = u
		}
	}
	require.NotNil(t, found)
	assert.Equal(t, len(body.Data), body.Meta.Total)
	keys := make([]string, 0, len(found))
	for k := range found {
		keys = append(keys, k)
	}
	assert.ElementsMatch(t, []string{"id", "full_name", "email", "role", "is_active", "last_login_at", "created_at"}, keys)
	assert.Equal(t, "ketua", found["role"])
	assert.Nil(t, found["last_login_at"])
	assert.NotContains(t, res.Body.String(), "password")
}

func TestUsersOfUnknownOrganizationIs404(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithPlatformSecret(secret))
	res := client(e, "Bearer "+secret).Do(http.MethodGet, path("tidak-ada")+"/users", nil)
	assert.Equal(t, http.StatusNotFound, res.Code)
	assert.Contains(t, res.Body.String(), "Organisasi tidak ditemukan")
}

func TestListsRejectWrongSecret(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithPlatformSecret(secret))
	for _, p := range []string{orgsPath, path(testutil.DefaultSlug) + "/users"} {
		res := client(e, "Bearer salah").Do(http.MethodGet, p, nil)
		assert.Equal(t, http.StatusUnauthorized, res.Code, p)
	}
}

// Permintaan lewat tunnel membawa CF-Connecting-IP: API platform tidak boleh terlihat dari internet.
func TestHiddenFromTunnel(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithPlatformSecret(secret))
	c := client(e, "Bearer "+secret)
	c.Header.Set("CF-Connecting-IP", "203.0.113.7")
	for _, p := range []string{orgsPath, path(testutil.DefaultSlug), path(testutil.DefaultSlug) + "/users"} {
		res := c.Do(http.MethodGet, p, nil)
		assert.Equal(t, http.StatusNotFound, res.Code, p)
	}
}
