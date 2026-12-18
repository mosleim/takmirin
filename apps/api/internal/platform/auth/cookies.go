package auth

import (
	"net/http"
	"time"
)

// Nama dan path cookie (00-OVERVIEW §5).
const (
	CookieAccess  = "access_token"
	CookieRefresh = "refresh_token"
	CookieCSRF    = "csrf_token"
	HeaderCSRF    = "X-CSRF-Token"

	refreshPath = "/api/v1/auth"
)

func (m *Manager) cookie(name, value, path string, ttl time.Duration, httpOnly bool) *http.Cookie {
	c := &http.Cookie{Name: name, Value: value, Path: path, HttpOnly: httpOnly, Secure: m.secure, SameSite: http.SameSiteLaxMode}
	if ttl > 0 {
		c.MaxAge = int(ttl.Seconds())
		c.Expires = m.now().Add(ttl)
	} else {
		c.MaxAge = -1
		c.Expires = time.Unix(0, 0)
	}
	return c
}

// SetCSRF memasang cookie csrf_token (bukan httpOnly agar dapat dibaca klien).
func (m *Manager) SetCSRF(w http.ResponseWriter, token string) {
	http.SetCookie(w, m.cookie(CookieCSRF, token, "/", RefreshTTL, false))
}

// SetSession memasang access_token, refresh_token, dan csrf_token.
func (m *Manager) SetSession(w http.ResponseWriter, access, refresh, csrf string) {
	http.SetCookie(w, m.cookie(CookieAccess, access, "/", AccessTTL, true))
	http.SetCookie(w, m.cookie(CookieRefresh, refresh, refreshPath, RefreshTTL, true))
	m.SetCSRF(w, csrf)
}

// ClearSession menghapus ketiga cookie.
func (m *Manager) ClearSession(w http.ResponseWriter) {
	http.SetCookie(w, m.cookie(CookieAccess, "", "/", 0, true))
	http.SetCookie(w, m.cookie(CookieRefresh, "", refreshPath, 0, true))
	http.SetCookie(w, m.cookie(CookieCSRF, "", "/", 0, false))
}
