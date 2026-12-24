package platform

import (
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/platform/api"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct {
	svc    *Service
	secret []byte
}

// NewHandler membuat handler platform.
func NewHandler(d *app.Deps) *Handler {
	return &Handler{svc: NewService(d), secret: []byte(d.Cfg.PlatformAPISecret)}
}

var _ api.ServerInterface = (*Handler)(nil)

// authorized membandingkan rahasia Bearer dalam waktu konstan.
func (h *Handler) authorized(r *http.Request) bool {
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	return ok && len(h.secret) > 0 && subtle.ConstantTimeCompare([]byte(token), h.secret) == 1
}

// GetPlatformOrganization mengembalikan metadata satu organisasi.
func (h *Handler) GetPlatformOrganization(w http.ResponseWriter, r *http.Request, slug string) {
	if !h.authorized(r) {
		httpx.Fail(w, r, httpx.Unauthenticated("Rahasia platform salah"))
		return
	}
	res, err := h.svc.Organization(r.Context(), slug)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, res)
}

// ListPlatformOrganizations mengembalikan semua organisasi.
func (h *Handler) ListPlatformOrganizations(w http.ResponseWriter, r *http.Request) {
	if !h.authorized(r) {
		httpx.Fail(w, r, httpx.Unauthenticated("Rahasia platform salah"))
		return
	}
	res, err := h.svc.Organizations(r.Context())
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	writeAll(w, res)
}

// ListPlatformOrganizationUsers mengembalikan pengguna satu organisasi.
func (h *Handler) ListPlatformOrganizationUsers(w http.ResponseWriter, r *http.Request, slug string) {
	if !h.authorized(r) {
		httpx.Fail(w, r, httpx.Unauthenticated("Rahasia platform salah"))
		return
	}
	res, err := h.svc.Users(r.Context(), slug)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	writeAll(w, res)
}

// SetPlatformOrganizationAccess mengatur akses satu organisasi.
func (h *Handler) SetPlatformOrganizationAccess(w http.ResponseWriter, r *http.Request, slug string) {
	if !h.authorized(r) {
		httpx.Fail(w, r, httpx.Unauthenticated("Rahasia platform salah"))
		return
	}
	var in api.PlatformAccessInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.Fail(w, r, httpx.Validation("Body bukan JSON yang sah"))
		return
	}
	res, err := h.svc.SetAccess(r.Context(), slug, in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, res)
}

// writeAll menulis seluruh daftar sebagai satu halaman.
func writeAll[T any](w http.ResponseWriter, items []T) {
	httpx.List(w, items, httpx.Meta{Page: 1, Limit: len(items), Total: len(items)})
}
