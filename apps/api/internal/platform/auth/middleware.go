package auth

import (
	"crypto/subtle"
	"net/http"

	"github.com/takmirin/api/internal/platform/httpx"
)

// Authenticate membaca cookie access_token; bila valid, claims ditaruh di context.
// Tidak menolak request (itu tugas rbac.Authorize) dan tidak memanggil DB.
func (m *Manager) Authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if c, err := r.Cookie(CookieAccess); err == nil && c.Value != "" {
			if claims, err := m.ParseAccess(c.Value); err == nil {
				r = r.WithContext(WithClaims(r.Context(), claims))
			}
		}
		next.ServeHTTP(w, r)
	})
}

// CSRF menerapkan double-submit untuk POST/PUT/PATCH/DELETE: header X-CSRF-Token harus sama dengan
// cookie csrf_token. exempt (boleh nil) menentukan request yang dikecualikan (login, endpoint publik).
func CSRF(exempt func(*http.Request) bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet, http.MethodHead, http.MethodOptions:
				next.ServeHTTP(w, r)
				return
			}
			if exempt != nil && exempt(r) {
				next.ServeHTTP(w, r)
				return
			}
			c, err := r.Cookie(CookieCSRF)
			h := r.Header.Get(HeaderCSRF)
			if err != nil || c.Value == "" || h == "" || subtle.ConstantTimeCompare([]byte(c.Value), []byte(h)) != 1 {
				httpx.Fail(w, r, httpx.Forbidden("Token CSRF tidak valid"))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
