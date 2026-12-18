package files

import (
	"io"
	"net/http"
	"net/url"
	"strconv"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/files/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler files.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

func urlEscape(s string) string { return url.PathEscape(s) }

// ToMeta memetakan baris files ke FileMeta.
func ToMeta(f db.File) api.FileMeta {
	return api.FileMeta{CreatedAt: f.CreatedAt, Id: f.ID, IsPublic: f.IsPublic, MimeType: f.MimeType,
		OriginalName: f.OriginalName, Purpose: api.FilePurpose(f.Purpose), SizeBytes: f.SizeBytes, Url: URL(f)}
}

// UploadFile menerima multipart (file, purpose, is_public).
func (h *Handler) UploadFile(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		httpx.Fail(w, r, httpx.Validation("Body multipart tidak valid"))
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		httpx.Fail(w, r, httpx.Validation("Berkas wajib diisi", httpx.FieldError{Field: "file", Message: "Wajib diisi"}))
		return
	}
	defer file.Close()
	isPublic, _ := strconv.ParseBool(r.FormValue("is_public"))
	c, _ := pauth.FromContext(r.Context())
	f, err := h.svc.Upload(r.Context(), c, UploadInput{Purpose: r.FormValue("purpose"), Filename: hdr.Filename, Data: file, IsPublic: isPublic})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, ToMeta(f))
}

func serve(w http.ResponseWriter, f db.File, rc io.ReadCloser, cache string) {
	defer rc.Close()
	w.Header().Set("Content-Type", f.MimeType)
	w.Header().Set("Content-Length", strconv.FormatInt(f.SizeBytes, 10))
	w.Header().Set("Content-Disposition", contentDisposition(f))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", cache)
	_, _ = io.Copy(w, rc)
}

// DownloadFile mengunduh berkas org (izin per purpose).
func (h *Handler) DownloadFile(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	f, rc, err := h.svc.Open(r.Context(), c, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	serve(w, f, rc, "private, max-age=0, must-revalidate")
}

// GetPublicFile mengunduh berkas is_public.
func (h *Handler) GetPublicFile(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	f, rc, err := h.svc.OpenPublic(r.Context(), id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	serve(w, f, rc, "public, max-age=3600")
}

// DeleteFile soft delete.
func (h *Handler) DeleteFile(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Delete(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}
