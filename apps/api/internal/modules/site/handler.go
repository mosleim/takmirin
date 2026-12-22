package site

import (
	"net/http"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/site/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler site.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

func publicCache(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "public, max-age=60")
	w.Header().Set("Vary", "Accept-Encoding")
}

// ListPages daftar halaman (admin).
func (h *Handler) ListPages(w http.ResponseWriter, r *http.Request, params api.ListPagesParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.List(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.List(w, rows, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreatePage membuat halaman.
func (h *Handler) CreatePage(w http.ResponseWriter, r *http.Request) {
	var req api.CreatePageRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.Create(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, p)
}

// GetPage satu halaman.
func (h *Handler) GetPage(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.Get(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, p)
}

// UpdatePage ubah halaman.
func (h *Handler) UpdatePage(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdatePageRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.Update(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, p)
}

// DeletePage hapus (soft) halaman.
func (h *Handler) DeletePage(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Delete(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// GetPublicDefaultSite slug situs publik bawaan.
func (h *Handler) GetPublicDefaultSite(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.DefaultSite(r.Context())
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	publicCache(w)
	httpx.OK(w, out)
}

// GetPublicSite profil + navigasi publik.
func (h *Handler) GetPublicSite(w http.ResponseWriter, r *http.Request, orgSlug api.OrgSlug) {
	out, err := h.svc.PublicSite(r.Context(), orgSlug)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	publicCache(w)
	httpx.OK(w, out)
}

// GetPublicPage halaman terbit.
func (h *Handler) GetPublicPage(w http.ResponseWriter, r *http.Request, orgSlug api.OrgSlug, slug api.SlugPath) {
	out, err := h.svc.PublicPage(r.Context(), orgSlug, slug)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	publicCache(w)
	httpx.OK(w, out)
}

// GetPublicOrgChart bagan organisasi periode aktif.
func (h *Handler) GetPublicOrgChart(w http.ResponseWriter, r *http.Request, orgSlug api.OrgSlug) {
	out, err := h.svc.PublicOrgChart(r.Context(), orgSlug)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	publicCache(w)
	httpx.OK(w, out)
}
