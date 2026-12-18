package health_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/config"
	"github.com/takmirin/api/internal/modules/health"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/spec"
)

func newRouter(t *testing.T) http.Handler {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Fatal("TEST_DATABASE_URL kosong (jalankan lewat `make test-api`)")
	}
	pool, err := pgxpool.New(context.Background(), url)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	doc, err := spec.Load()
	require.NoError(t, err)
	d := &app.Deps{Cfg: config.Config{Version: "test"}, Pool: pool, Log: zerolog.Nop(), Spec: doc}

	r := chi.NewRouter()
	r.Use(httpx.OapiValidator(doc))
	health.New().Register(r, d)
	return r
}

func TestGetHealth(t *testing.T) {
	r := newRouter(t)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/health", nil))
	require.Equal(t, http.StatusOK, w.Code)
	require.JSONEq(t, `{"data":{"status":"ok","db":"ok","version":"test"}}`, w.Body.String())
}

func TestUnknownRoute_ProblemJSON(t *testing.T) {
	r := newRouter(t)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/tidak-ada", nil))
	require.Equal(t, http.StatusNotFound, w.Code)
	require.Equal(t, "application/problem+json", w.Header().Get("Content-Type"))
	require.Contains(t, w.Body.String(), "NOT_FOUND")
}
