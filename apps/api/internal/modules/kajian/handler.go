package kajian

import (
	"errors"
	"mime/multipart"
	"net/http"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/kajian/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler kajian.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

// formFile membaca multipart dengan batas ukuran total; melebihi batas -> 413.
func formFile(w http.ResponseWriter, r *http.Request, limit int64) (multipart.File, *multipart.FileHeader, error) {
	r.Body = http.MaxBytesReader(w, r.Body, limit+(1<<20))
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			return nil, nil, httpx.FileTooLarge("Ukuran berkas melebihi batas")
		}
		return nil, nil, httpx.Validation("Body multipart tidak valid")
	}
	f, hdr, err := r.FormFile("file")
	if err != nil {
		return nil, nil, httpx.Validation("Berkas wajib diisi", httpx.FieldError{Field: "file", Message: "Wajib diisi"})
	}
	return f, hdr, nil
}

// ListKajian daftar kajian.
func (h *Handler) ListKajian(w http.ResponseWriter, r *http.Request, params api.ListKajianParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.List(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.List(w, rows, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreateKajian membuat kajian.
func (h *Handler) CreateKajian(w http.ResponseWriter, r *http.Request) {
	var req api.CreateKajianRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Create(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, out)
}

// DeleteKajian hapus kajian.
func (h *Handler) DeleteKajian(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Delete(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// GetKajian detail kajian.
func (h *Handler) GetKajian(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Get(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// UpdateKajian ubah kajian.
func (h *Handler) UpdateKajian(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateKajianRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Update(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// SetKajianAttendance catat kehadiran.
func (h *Handler) SetKajianAttendance(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.SetKajianAttendanceRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.SetAttendance(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// AddKajianMaterial tambah materi (multipart: file, title).
func (h *Handler) AddKajianMaterial(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	f, hdr, err := formFile(w, r, maxMaterialBytes)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	defer f.Close()
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.AddMaterial(r.Context(), c, id, r.FormValue("title"), hdr.Filename, f)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, out)
}

// RemoveKajianMaterial hapus materi.
func (h *Handler) RemoveKajianMaterial(w http.ResponseWriter, r *http.Request, id api.IdPath, fileId api.FileIdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.RemoveMaterial(r.Context(), c, id, fileId); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// UploadKajianPoster unggah poster (multipart: file).
func (h *Handler) UploadKajianPoster(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	f, hdr, err := formFile(w, r, maxPosterBytes)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	defer f.Close()
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.UploadPoster(r.Context(), c, id, hdr.Filename, f)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// GetPublicKajian daftar kajian publik.
func (h *Handler) GetPublicKajian(w http.ResponseWriter, r *http.Request, orgSlug api.OrgSlug, _ api.GetPublicKajianParams) {
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.PublicKajian(r.Context(), orgSlug, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	httpx.List(w, rows, httpx.Meta{Page: page, Limit: limit, Total: total})
}
