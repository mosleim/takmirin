package tenant_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

// publicPaths membuat berkas publik dan dokumen milik organisasi pada host, lalu mengembalikan URL publiknya.
func publicPaths(t *testing.T, c *testutil.Client) (file, verify string) {
	t.Helper()
	var out struct {
		Data struct {
			ID         string `json:"id"`
			VerifyCode string `json:"verify_code"`
		} `json:"data"`
	}
	r := c.Multipart("POST", "/files", map[string]string{"purpose": "poster", "is_public": "true"}, "p.png", "image/png", []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"))
	require.Equal(t, http.StatusCreated, r.Code, r.Body.String())
	r.JSON(t, &out)
	file = "/public/files/" + out.Data.ID
	r = c.Multipart("POST", "/documents", map[string]string{"title": "SK", "category": "umum"}, "a.pdf", "application/pdf", []byte("%PDF-1.4\n%%EOF"))
	require.Equal(t, http.StatusCreated, r.Code, r.Body.String())
	r.JSON(t, &out)
	return file, "/public/verify/" + out.Data.VerifyCode
}

func TestPublicFileAndVerifyBoundToHost(t *testing.T) {
	f := setup(t)
	file, verify := publicPaths(t, f.loggedIn(hostA, f.userA))

	for _, p := range []string{file, verify} {
		require.Equal(t, http.StatusOK, f.client(hostA).GET(p).Code, p)
		testutil.AssertProblem(t, f.client(hostB).GET(p), http.StatusNotFound, "NOT_FOUND")
		// Host tanpa organisasi (mis. domain lama pada QR tercetak) tetap dilayani.
		for _, host := range []string{"lama.lain.test", base, hostUnknown} {
			require.Equal(t, http.StatusOK, f.client(host).GET(p).Code, "%s %s", host, p)
		}
	}
}

func TestDisabledOrgPublicContent(t *testing.T) {
	f := setup(t)
	file, verify := publicPaths(t, f.loggedIn(hostB, f.userB))
	_, err := f.Pool.Exec(context.Background(), "UPDATE organizations SET deleted_at = now() WHERE slug = 'org-b'")
	require.NoError(t, err)

	for _, p := range []string{file, verify} {
		for _, host := range []string{hostB, "lama.lain.test"} {
			testutil.AssertProblem(t, f.client(host).GET(p), http.StatusNotFound, "NOT_FOUND")
		}
	}
}

// Organisasi yang dinonaktifkan pengelola tidak boleh tetap terbuka lewat host tanpa organisasi.
func TestBlockedOrgPublicContentOnHostWithoutOrganization(t *testing.T) {
	f := setup(t)
	file, verify := publicPaths(t, f.loggedIn(hostB, f.userB))
	_, err := f.Pool.Exec(context.Background(), "UPDATE organizations SET access = 'blocked' WHERE slug = 'org-b'")
	require.NoError(t, err)

	for _, p := range []string{file, verify} {
		testutil.AssertProblem(t, f.client(hostB).GET(p), http.StatusForbidden, "ORG_BLOCKED")
		testutil.AssertProblem(t, f.client("lama.lain.test").GET(p), http.StatusNotFound, "NOT_FOUND")
	}
}
