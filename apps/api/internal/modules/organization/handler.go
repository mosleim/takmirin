package organization

import (
	"bytes"
	"io"
	"net/http"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/organization/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler organization.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

// readBody membaca body mentah dan memetakannya ke v.
func readBody(r *http.Request, v any) ([]byte, error) {
	b, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, err
	}
	r.Body = io.NopCloser(bytes.NewReader(b))
	return b, httpx.Bind(r, v)
}

// GetOrganization profil organisasi.
func (h *Handler) GetOrganization(w http.ResponseWriter, r *http.Request) {
	c, _ := pauth.FromContext(r.Context())
	o, err := h.svc.Get(r.Context(), c.OrgID)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, o)
}

// UpdateOrganization ubah profil.
func (h *Handler) UpdateOrganization(w http.ResponseWriter, r *http.Request) {
	var req api.UpdateOrganizationRequest
	body, err := readBody(r, &req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	o, err := h.svc.Update(r.Context(), c.OrgID, body, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, o)
}

// UploadOrganizationLogo unggah logo (multipart field file).
func (h *Handler) UploadOrganizationLogo(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(4 << 20); err != nil {
		httpx.Fail(w, r, httpx.Validation("Body multipart tidak valid"))
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		httpx.Fail(w, r, httpx.Validation("Berkas wajib diisi", httpx.FieldError{Field: "file", Message: "Wajib diisi"}))
		return
	}
	defer file.Close()
	c, _ := pauth.FromContext(r.Context())
	o, err := h.svc.UploadLogo(r.Context(), c, hdr.Filename, file)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, o)
}

// GetOrganizationSettings pengaturan.
func (h *Handler) GetOrganizationSettings(w http.ResponseWriter, r *http.Request) {
	c, _ := pauth.FromContext(r.Context())
	s, err := h.svc.Settings(r.Context(), c.OrgID)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, s)
}

// UpdateOrganizationSettings ubah pengaturan.
func (h *Handler) UpdateOrganizationSettings(w http.ResponseWriter, r *http.Request) {
	var req api.UpdateOrganizationSettingsRequest
	body, err := readBody(r, &req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	s, err := h.svc.UpdateSettings(r.Context(), c.OrgID, body, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, s)
}

// PreviewLetterNumbering contoh nomor surat.
func (h *Handler) PreviewLetterNumbering(w http.ResponseWriter, r *http.Request) {
	var req api.NumberingPreviewRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.PreviewNumbering(r.Context(), c.OrgID, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, p)
}

// ListModules katalog modul + status.
func (h *Handler) ListModules(w http.ResponseWriter, r *http.Request, _ api.ListModulesParams) {
	c, _ := pauth.FromContext(r.Context())
	mods, err := h.svc.Modules(r.Context(), c.OrgID)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.List(w, mods, httpx.Meta{Page: 1, Limit: len(mods), Total: len(mods)})
}

// SetModuleEnabled aktif/nonaktifkan modul.
func (h *Handler) SetModuleEnabled(w http.ResponseWriter, r *http.Request, key api.ModuleKeyPath) {
	var req api.SetModuleEnabledRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	m, err := h.svc.SetModuleEnabled(r.Context(), c.OrgID, string(key), req.Enabled)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, m)
}
