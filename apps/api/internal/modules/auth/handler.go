package auth

import (
	"errors"
	"net"
	"net/http"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/auth/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct {
	d   *app.Deps
	svc *Service
}

// NewHandler membuat handler auth.
func NewHandler(d *app.Deps) *Handler { return &Handler{d: d, svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

func clientIP(r *http.Request) string {
	if h, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return h
	}
	return r.RemoteAddr
}

func refreshCookie(r *http.Request) string {
	if c, err := r.Cookie(pauth.CookieRefresh); err == nil {
		return c.Value
	}
	return ""
}

// GetCsrf memasang cookie csrf_token.
func (h *Handler) GetCsrf(w http.ResponseWriter, r *http.Request) {
	t, err := pauth.NewCSRFToken()
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	h.d.Auth.SetCSRF(w, t)
	httpx.OK(w, api.OkResult{Ok: true})
}

// Login masuk dengan email + kata sandi.
func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var req api.LoginRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	sess, me, err := h.svc.Login(r.Context(), string(req.Email), req.Password, clientIP(r), r.UserAgent())
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	h.d.Auth.SetSession(w, sess.access, sess.refresh, sess.csrf)
	httpx.OK(w, me)
}

// RefreshSession merotasi refresh token.
func (h *Handler) RefreshSession(w http.ResponseWriter, r *http.Request) {
	sess, err := h.svc.Refresh(r.Context(), refreshCookie(r), clientIP(r), r.UserAgent())
	if err != nil {
		var ae *httpx.AppError
		if errors.As(err, &ae) && ae.Status == http.StatusUnauthorized {
			h.d.Auth.ClearSession(w)
		}
		httpx.Fail(w, r, err)
		return
	}
	h.d.Auth.SetSession(w, sess.access, sess.refresh, sess.csrf)
	httpx.OK(w, api.OkResult{Ok: true})
}

// Logout mengakhiri sesi.
func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Logout(r.Context(), c, refreshCookie(r)); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	h.d.Auth.ClearSession(w)
	httpx.NoContent(w)
}

// GetMe profil sesi.
func (h *Handler) GetMe(w http.ResponseWriter, r *http.Request) {
	c, _ := pauth.FromContext(r.Context())
	me, err := h.svc.Me(r.Context(), c)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, me)
}

// GetAuthConfig memberi tahu halaman login fitur yang aktif.
func (h *Handler) GetAuthConfig(w http.ResponseWriter, _ *http.Request) {
	httpx.OK(w, api.AuthConfig{PasswordReset: h.d.Cfg.MailEnabled()})
}

// ForgotPassword meminta tautan atur ulang sandi; jawabannya tidak bergantung pada ada tidaknya akun.
func (h *Handler) ForgotPassword(w http.ResponseWriter, r *http.Request) {
	var req api.ForgotPasswordRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if err := h.svc.ForgotPassword(r.Context(), req.Email, clientIP(r)); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, api.OkResult{Ok: true})
}

// ResetPassword mengganti sandi memakai token dari email.
func (h *Handler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	var req api.ResetPasswordRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if err := h.svc.ResetPassword(r.Context(), req.Token, req.Password, clientIP(r)); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// ChangePassword mengganti sandi sendiri.
func (h *Handler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	var req api.ChangePasswordRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.ChangePassword(r.Context(), c, req.CurrentPassword, req.NewPassword, refreshCookie(r)); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}
