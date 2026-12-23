package server

import (
	"net/http"
	"strings"

	"github.com/takmirin/api/internal/platform/httpx"
)

const signupPath = "/api/v1/public/signup"

func isSignupPath(p string) bool { return p == signupPath || strings.HasPrefix(p, signupPath+"/") }

// corsFor mengizinkan satu origin lain (halaman depan) memanggil endpoint pendaftaran saja, tanpa cookie
// (Allow-Credentials sengaja tidak pernah dikirim). origin kosong = tidak berbuat apa-apa.
func corsFor(origin string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		if origin == "" {
			return next
		}
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !isSignupPath(r.URL.Path) {
				next.ServeHTTP(w, r)
				return
			}
			h := w.Header()
			h.Add("Vary", "Origin")
			allowed := r.Header.Get("Origin") == origin
			if allowed {
				h.Set("Access-Control-Allow-Origin", origin)
			}
			if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "" {
				if allowed {
					h.Set("Access-Control-Allow-Methods", "GET, POST")
					h.Set("Access-Control-Allow-Headers", "Content-Type")
				}
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// signupGate membalas 404 untuk seluruh endpoint pendaftaran bila fiturnya mati, sebelum validasi apa pun.
func signupGate(enabled bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		if enabled {
			return next
		}
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if isSignupPath(r.URL.Path) {
				httpx.Fail(w, r, httpx.NotFound("Pendaftaran mandiri tidak aktif"))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
