package webui_test

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/webui"
)

func setup(t *testing.T) http.Handler {
	dir := t.TempDir()
	require.NoError(t, os.MkdirAll(filepath.Join(dir, "assets"), 0o755))
	for f, c := range map[string]string{
		"index.html": "<html>SPA</html>", "sw.js": "//sw", "manifest.webmanifest": "{}",
		"assets/app-abc.js": "console.log(1)",
	} {
		require.NoError(t, os.WriteFile(filepath.Join(dir, f), []byte(c), 0o644))
	}
	api := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"error":"api"}`))
	})
	return webui.Mux(api, dir)
}

func get(h http.Handler, method, p string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, p, nil))
	return rec
}

func TestServing(t *testing.T) {
	h := setup(t)
	cases := []struct {
		method, path string
		code         int
		cache, body  string
	}{
		{"GET", "/", 200, "no-cache", "SPA"},
		{"GET", "/login", 200, "no-cache", "SPA"},
		{"GET", "/p/slug-apa-saja", 200, "no-cache", "SPA"},
		{"GET", "/sw.js", 200, "no-cache", "//sw"},
		{"GET", "/manifest.webmanifest", 200, "no-cache", "{}"},
		{"GET", "/assets/app-abc.js", 200, "public, max-age=31536000, immutable", "console"},
		{"GET", "/assets/hilang.js", 404, "", ""},
		{"GET", "/assets/", 200, "no-cache", "SPA"}, // tanpa listing direktori
		{"GET", "/../../etc/passwd", 200, "no-cache", "SPA"},
		{"GET", "/api/v1/tidak-ada", 404, "", `{"error":"api"}`},
		{"GET", "/api", 404, "", `{"error":"api"}`},
		{"POST", "/login", 405, "", ""},
	}
	for _, c := range cases {
		rec := get(h, c.method, c.path)
		require.Equal(t, c.code, rec.Code, c.path)
		if c.cache != "" {
			require.Equal(t, c.cache, rec.Header().Get("Cache-Control"), c.path)
		}
		require.True(t, strings.Contains(rec.Body.String(), c.body), c.path)
	}
	require.Equal(t, "application/manifest+json", get(h, "GET", "/manifest.webmanifest").Header().Get("Content-Type"))
	require.Equal(t, "application/json", get(h, "GET", "/api/v1/x").Header().Get("Content-Type"))
}
