package lettersout

import (
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/lettersout/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler lettersout.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

func toTemplate(t db.LetterTemplate) api.LetterTemplate {
	var sub *string
	if t.SubjectDefault != "" {
		sub = &t.SubjectDefault
	}
	return api.LetterTemplate{BodyHtml: t.BodyHtml, Code: t.Code, CreatedAt: t.CreatedAt, Id: t.ID, IsActive: t.IsActive,
		Name: t.Name, SubjectDefault: sub, UpdatedAt: t.UpdatedAt, Fields: decodeFields(t.Fields)}
}

func toLetter(l db.LettersOut) api.LetterOut {
	var seqNo *int
	if l.NumberSeq != nil {
		v := int(*l.NumberSeq)
		seqNo = &v
	}
	signers := l.SignerIds
	if signers == nil {
		signers = []openapi_types.UUID{}
	}
	return api.LetterOut{ApprovedAt: l.ApprovedAt, BodyHtml: l.BodyHtml, Code: l.Code, CreatedAt: l.CreatedAt, CreatedBy: l.CreatedBy,
		DocumentId: l.DocumentID, Id: l.ID, LetterDate: openapi_types.Date{Time: l.LetterDate.Time}, NumberSeq: seqNo, NumberText: l.NumberText,
		PublishedAt: l.PublishedAt, Recipient: l.Recipient, ReviewNote: l.ReviewNote, SignerIds: signers, Status: api.LetterOutStatus(l.Status),
		Subject: l.Subject, SubmittedAt: l.SubmittedAt, TemplateId: l.TemplateID, UpdatedAt: l.UpdatedAt, VoidReason: l.VoidReason, VoidedAt: l.VoidedAt,
		Fields: decodeFields(l.Fields), FieldValues: decodeValues(l.FieldValues)}
}

// ---- templat ----

// ListLetterTemplates daftar templat.
func (h *Handler) ListLetterTemplates(w http.ResponseWriter, r *http.Request, params api.ListLetterTemplatesParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.ListTemplates(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.LetterTemplate, len(rows))
	for i, t := range rows {
		out[i] = toTemplate(t)
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreateLetterTemplate buat templat.
func (h *Handler) CreateLetterTemplate(w http.ResponseWriter, r *http.Request) {
	var req api.CreateLetterTemplateRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	t, err := h.svc.CreateTemplate(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, toTemplate(t))
}

// GetLetterTemplate detail templat.
func (h *Handler) GetLetterTemplate(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	t, err := h.svc.GetTemplate(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toTemplate(t))
}

// UpdateLetterTemplate ubah templat.
func (h *Handler) UpdateLetterTemplate(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateLetterTemplateRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	t, err := h.svc.UpdateTemplate(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toTemplate(t))
}

// DeleteLetterTemplate hapus (soft) templat.
func (h *Handler) DeleteLetterTemplate(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.DeleteTemplate(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// ---- surat keluar ----

// ListLettersOut daftar surat keluar.
func (h *Handler) ListLettersOut(w http.ResponseWriter, r *http.Request, params api.ListLettersOutParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.List(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.LetterOut, len(rows))
	for i, l := range rows {
		out[i] = toLetter(l)
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreateLetterOut buat draf.
func (h *Handler) CreateLetterOut(w http.ResponseWriter, r *http.Request) {
	var req api.CreateLetterOutRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	l, err := h.svc.Create(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, toLetter(l))
}

// GetLetterOut detail surat.
func (h *Handler) GetLetterOut(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	l, err := h.svc.Get(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toLetter(l))
}

// UpdateLetterOut ubah draf.
func (h *Handler) UpdateLetterOut(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateLetterOutRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	l, err := h.svc.Update(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toLetter(l))
}

// DeleteLetterOut hapus draf.
func (h *Handler) DeleteLetterOut(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Delete(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h *Handler) transition(w http.ResponseWriter, r *http.Request, fn func(c pauth.Claims) (db.LettersOut, error)) {
	c, _ := pauth.FromContext(r.Context())
	l, err := fn(c)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toLetter(l))
}

// SubmitLetterOut draft -> review.
func (h *Handler) SubmitLetterOut(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	h.transition(w, r, func(c pauth.Claims) (db.LettersOut, error) { return h.svc.Submit(r.Context(), c, id) })
}

// ApproveLetterOut review -> signing (alokasi nomor).
func (h *Handler) ApproveLetterOut(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	h.transition(w, r, func(c pauth.Claims) (db.LettersOut, error) { return h.svc.Approve(r.Context(), c, id) })
}

// RejectLetterOut review -> draft.
func (h *Handler) RejectLetterOut(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.RejectLetterOutRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	h.transition(w, r, func(c pauth.Claims) (db.LettersOut, error) { return h.svc.Reject(r.Context(), c, id, req.Note) })
}

// VoidLetterOut signing -> void.
func (h *Handler) VoidLetterOut(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.VoidLetterOutRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	h.transition(w, r, func(c pauth.Claims) (db.LettersOut, error) { return h.svc.Void(r.Context(), c, id, req.Reason) })
}

func writePDF(w http.ResponseWriter, name string, data []byte) {
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.Header().Set("Content-Disposition", `inline; filename="`+name+`"`)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-store")
	_, _ = w.Write(data)
}

// PreviewLetterOutPdf PDF draf bertanda air.
func (h *Handler) PreviewLetterOutPdf(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	data, err := h.svc.Preview(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	writePDF(w, "draf-surat.pdf", data)
}

// DownloadLetterOutPdf PDF bernomor / bertanda tangan.
func (h *Handler) DownloadLetterOutPdf(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	f, rc, err := h.svc.OpenPDF(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	defer rc.Close()
	name := strings.ReplaceAll(f.OriginalName, `"`, "")
	w.Header().Set("Content-Type", f.MimeType)
	w.Header().Set("Content-Length", strconv.FormatInt(f.SizeBytes, 10))
	w.Header().Set("Content-Disposition", `inline; filename="`+name+`"; filename*=UTF-8''`+url.PathEscape(f.OriginalName))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=0, must-revalidate")
	_, _ = io.Copy(w, rc)
}
