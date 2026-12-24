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

// isPasswordResetPath: dua endpoint yang butuh email keluar (getAuthConfig selalu tersedia).
func isPasswordResetPath(p string) bool {
	return p == "/api/v1/auth/forgot-password" || p == "/api/v1/auth/reset-password"
}

// isPlatformPath: API pengelola layanan.
func isPlatformPath(p string) bool { return strings.HasPrefix(p, "/api/v1/platform/") }

// featureGate membalas 404 untuk endpoint fitur yang mati, sebelum validasi apa pun.
func featureGate(enabled bool, match func(path string) bool, message string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		if enabled {
			return next
		}
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if match(r.URL.Path) {
				httpx.Fail(w, r, httpx.NotFound(message))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// hideFromTunnel membalas 404 pada permintaan yang membawa CF-Connecting-IP (datang dari internet lewat tunnel).
func hideFromTunnel(match func(path string) bool, message string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if match(r.URL.Path) && r.Header.Get("CF-Connecting-IP") != "" {
				httpx.Fail(w, r, httpx.NotFound(message))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
