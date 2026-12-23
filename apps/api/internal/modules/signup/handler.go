package signup

import (
	"net"
	"net/http"
	"net/netip"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/signup/api"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler signup.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

// clientIP: RemoteAddr yang sudah disesuaikan router menurut TRUSTED_PROXY.
func clientIP(r *http.Request) string {
	if h, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return h
	}
	return r.RemoteAddr
}

// limitKey: satu pelanggan IPv6 lazim memegang satu /64 penuh, jadi batas laju dihitung per /64.
func limitKey(ip string) string {
	a, err := netip.ParseAddr(ip)
	if err != nil || a.Unmap().Is4() {
		return ip
	}
	p, err := a.WithZone("").Prefix(64)
	if err != nil {
		return ip
	}
	return p.String()
}

// CheckSignupSlug cek ketersediaan alamat.
func (h *Handler) CheckSignupSlug(w http.ResponseWriter, r *http.Request, params api.CheckSignupSlugParams) {
	res, err := h.svc.CheckSlug(r.Context(), params.Slug, clientIP(r))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, res)
}

// CreateSignup menyimpan permintaan pendaftaran dan mengirim email verifikasi.
func (h *Handler) CreateSignup(w http.ResponseWriter, r *http.Request) {
	var req api.SignupRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if err := h.svc.Create(r.Context(), req, clientIP(r)); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, api.OkResult{Ok: true})
}

// VerifySignup menukar token dari email menjadi organisasi aktif.
func (h *Handler) VerifySignup(w http.ResponseWriter, r *http.Request) {
	var req api.SignupVerifyRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	res, err := h.svc.Verify(r.Context(), req.Token, clientIP(r))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, res)
}
