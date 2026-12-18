package lettersin

import (
	"net/http"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/files"
	"github.com/takmirin/api/internal/modules/lettersin/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler lettersin.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

func strPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func toLetter(v letterView) api.LetterIn {
	atts := make([]api.FileMeta, len(v.Files))
	for i, f := range v.Files {
		atts[i] = api.FileMeta{CreatedAt: f.CreatedAt, Id: f.ID, IsPublic: f.IsPublic, MimeType: f.MimeType,
			OriginalName: f.OriginalName, Purpose: api.FilePurpose(f.Purpose), SizeBytes: f.SizeBytes, Url: files.URL(f)}
	}
	return api.LetterIn{AgendaNo: v.AgendaNo, Attachments: atts, Category: api.LetterCategory(v.Category), CreatedAt: v.CreatedAt,
		CreatedBy: v.CreatedBy, Id: v.ID, LetterDate: openapi_types.Date{Time: v.LetterDate.Time}, LetterNumber: strPtr(v.LetterNumber),
		ReceivedDate: openapi_types.Date{Time: v.ReceivedDate.Time}, Sender: v.Sender, Status: api.LetterInStatus(v.Status),
		Subject: v.Subject, Summary: strPtr(v.Summary), UpdatedAt: v.UpdatedAt}
}

func toDisposition(d db.ListDispositionsRow) api.Disposition {
	var due *openapi_types.Date
	if d.DueDate.Valid {
		due = &openapi_types.Date{Time: d.DueDate.Time}
	}
	subject := d.LetterSubject
	return api.Disposition{CompletedAt: d.CompletedAt, CreatedAt: d.CreatedAt, DueDate: due, FromUserId: d.FromUserID,
		FromUserName: d.FromUserName, Id: d.ID, Instruction: d.Instruction, LetterInId: d.LetterInID, LetterSubject: &subject,
		Note: strPtr(d.Note), Priority: api.DispositionPriority(d.Priority), Status: api.DispositionStatus(d.Status),
		ToUserId: d.ToUserID, ToUserName: d.ToUserName, UpdatedAt: d.UpdatedAt}
}

// ListLettersIn daftar surat masuk.
func (h *Handler) ListLettersIn(w http.ResponseWriter, r *http.Request, params api.ListLettersInParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.List(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.LetterIn, len(rows))
	for i, l := range rows {
		out[i] = toLetter(l)
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreateLetterIn mencatat surat masuk.
func (h *Handler) CreateLetterIn(w http.ResponseWriter, r *http.Request) {
	var req api.CreateLetterInRequest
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

// GetLetterIn detail surat.
func (h *Handler) GetLetterIn(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	l, err := h.svc.Get(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toLetter(l))
}

// UpdateLetterIn ubah surat.
func (h *Handler) UpdateLetterIn(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateLetterInRequest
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

// DeleteLetterIn hapus (soft) surat.
func (h *Handler) DeleteLetterIn(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Delete(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// SetLetterInStatus ubah status surat.
func (h *Handler) SetLetterInStatus(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.SetLetterInStatusRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	l, err := h.svc.SetStatus(r.Context(), c, id, string(req.Status))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toLetter(l))
}

// AddLetterInAttachment tambah lampiran (multipart file).
func (h *Handler) AddLetterInAttachment(w http.ResponseWriter, r *http.Request, id api.IdPath) {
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
	c, _ := pauth.FromContext(r.Context())
	l, err := h.svc.AddAttachment(r.Context(), c, id, hdr.Filename, file)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, toLetter(l))
}

// RemoveLetterInAttachment hapus lampiran.
func (h *Handler) RemoveLetterInAttachment(w http.ResponseWriter, r *http.Request, id api.IdPath, fileID api.FileIdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.RemoveAttachment(r.Context(), c, id, fileID); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func listDispositionsOut(w http.ResponseWriter, r *http.Request, rows []db.ListDispositionsRow, total int64, page, limit int, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.Disposition, len(rows))
	for i, d := range rows {
		out[i] = toDisposition(d)
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// ListDispositions daftar disposisi suatu surat.
func (h *Handler) ListDispositions(w http.ResponseWriter, r *http.Request, id api.IdPath, params api.ListDispositionsParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.ListByLetter(r.Context(), c.OrgID, id, params, page, limit)
	listDispositionsOut(w, r, rows, total, page, limit, err)
}

// ListMyDispositions disposisi untuk saya.
func (h *Handler) ListMyDispositions(w http.ResponseWriter, r *http.Request, params api.ListMyDispositionsParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.ListMine(r.Context(), c, params, page, limit)
	listDispositionsOut(w, r, rows, total, page, limit, err)
}

// CreateDisposition buat disposisi.
func (h *Handler) CreateDisposition(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.CreateDispositionRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	d, err := h.svc.CreateDisposition(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, toDisposition(d))
}

// UpdateDispositionStatus ubah status disposisi.
func (h *Handler) UpdateDispositionStatus(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateDispositionStatusRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	d, err := h.svc.UpdateDispositionStatus(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toDisposition(d))
}
