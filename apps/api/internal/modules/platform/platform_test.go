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
