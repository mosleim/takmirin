// Package server merakit router HTTP lengkap (middleware global + semua modul). Dipakai cmd/server dan testutil.
package server

import (
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/rs/zerolog"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules"
	"github.com/takmirin/api/internal/platform/audit"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/orgaccess"
	"github.com/takmirin/api/internal/platform/rbac"
	"github.com/takmirin/api/internal/platform/tenant"
)

// MaxRequestBytes batas ukuran body request (berkas terbesar 20 MB + overhead multipart).
const MaxRequestBytes = 26 << 20

// NewRouter merakit middleware global dan memasang semua modul.
// Urutan: requestID -> logger -> recover -> CORS/gerbang fitur -> CSRF -> Authenticate -> organisasi host -> akses organisasi -> Authorize -> validator OpenAPI -> handler.
func NewRouter(d *app.Deps) (http.Handler, error) {
	httpx.SetLogger(d.Log)
	resolver, err := rbac.NewResolver(d.Spec)
	if err != nil {
		return nil, err
	}
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(realIP(d.Cfg.TrustedProxy))
	r.Use(requestLogger(d.Log))
	r.Use(httpx.Recoverer(d.Log))
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(middleware.Compress(5))
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			req.Body = http.MaxBytesReader(w, req.Body, MaxRequestBytes)
			next.ServeHTTP(w, req)
		})
	})
	r.Use(audit.Middleware)
	r.Use(corsFor(d.Cfg.SignupOrigin))
	r.Use(featureGate(d.Cfg.SignupEnabled(), isSignupPath, "Pendaftaran mandiri tidak aktif"))
	r.Use(featureGate(d.Cfg.MailEnabled(), isPasswordResetPath, "Lupa sandi tidak aktif"))
	r.Use(featureGate(d.Cfg.PlatformEnabled(), isPlatformPath, "API platform tidak aktif"))
	r.Use(hideFromTunnel(isPlatformPath, "API platform tidak aktif"))
	r.Use(auth.CSRF(csrfExempt(resolver)))
	r.Use(d.Auth.Authenticate)
	r.Use(tenant.Middleware(d.Cfg, resolver, d.Q))
	r.Use(orgaccess.Middleware(d.Cfg, resolver, d.Q))
	r.Use(rbac.Authorize(resolver, d.Modules))
	r.Use(httpx.OapiValidator(d.Spec))
	// Rute di luar kontrak sudah ditolak validator (404); ini jaring pengaman bila ada rute tanpa handler.
	r.NotFound(func(w http.ResponseWriter, req *http.Request) {
		httpx.Fail(w, req, httpx.NotFound("Rute tidak ada di kontrak API"))
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, req *http.Request) {
		httpx.Fail(w, req, httpx.NotFound("Rute tidak ada di kontrak API"))
	})
	modules.RegisterAll(r, d)
	return r, nil
}

// csrfExempt: login dan operasi publik dikecualikan, kecuali refreshSession (cookie-driven, tetap wajib CSRF).
func csrfExempt(rs *rbac.Resolver) func(*http.Request) bool {
	return func(r *http.Request) bool {
		op, ok := rs.Find(r)
		if !ok {
			return false
		}
		return op.Permission == rbac.Public && op.OperationID != "refreshSession"
	}
}

func requestLogger(log zerolog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			next.ServeHTTP(ww, r)
			log.Info().
				Str("request_id", middleware.GetReqID(r.Context())).
				Str("method", r.Method).Str("path", r.URL.Path).
				Int("status", ww.Status()).Dur("dur", time.Since(start)).Msg("http")
		})
	}
}
