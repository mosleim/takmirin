package documents

import (
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/documents/api"
	"github.com/takmirin/api/internal/modules/files"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct {
	svc     *service
	limiter *pauth.Limiter // verifikasi publik: 60 request/menit/IP
}

// NewHandler membuat handler documents.
func NewHandler(d *app.Deps) *Handler {
	return &Handler{svc: newService(d), limiter: pauth.NewLimiter(60, time.Minute)}
}

var _ api.ServerInterface = (*Handler)(nil)

func toSignature(r sigRow) api.DocumentSignature {
	return api.DocumentSignature{DeclineReason: r.DeclineReason, DocSha256: r.DocSha256, DocumentId: r.DocumentID, Id: r.ID,
		SignedAt: r.SignedAt, SignerName: r.SignerName, SignerUserId: r.SignerUserID, Status: api.SignatureStatus(r.Status), StepOrder: int(r.StepOrder)}
}

func toSignatures(rows []sigRow) []api.DocumentSignature {
	out := make([]api.DocumentSignature, len(rows))
	for i, r := range rows {
		out[i] = toSignature(r)
	}
	return out
}

func toDocument(d Document, sigs []sigRow) api.Document {
	return api.Document{Category: api.DocumentCategory(d.Category), CompletedAt: d.CompletedAt, CreatedAt: d.CreatedAt, CreatedBy: d.CreatedBy,
		DeclinedReason: d.DeclinedReason, FileId: d.FileID, FileSha256: d.FileSha256, Id: d.ID, Kind: api.DocumentKind(d.Kind),
		LockedAt: d.LockedAt, SignedFileId: d.SignedFileID, SignedSha256: d.SignedSha256, Signers: toSignatures(sigs),
		SourceLetterOutId: d.SourceLetterOutID, Status: api.DocumentStatus(d.Status), Title: d.Title, UpdatedAt: d.UpdatedAt, VerifyCode: d.VerifyCode}
}

func clientIP(r *http.Request) *netip.Addr {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if a, err := netip.ParseAddr(host); err == nil {
		return &a
	}
	return nil
}

func claims(r *http.Request) pauth.Claims {
	c, _ := pauth.FromContext(r.Context())
	return c
}

// ListDocuments daftar dokumen.
func (h *Handler) ListDocuments(w http.ResponseWriter, r *http.Request, p api.ListDocumentsParams) {
	page, limit := httpx.PageParams(r)
	scope, sort := string(api.DocumentScopeAll), ""
	if p.Scope != nil {
		scope = string(*p.Scope)
	}
	if p.Sort != nil {
		sort = *p.Sort
	}
	var status, category *string
	if p.Status != nil {
		v := string(*p.Status)
		status = &v
	}
	if p.Category != nil {
		v := string(*p.Category)
		category = &v
	}
	rows, sigs, total, err := h.svc.List(r.Context(), claims(r), scope, status, category, p.Q, sort, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.Document, len(rows))
	for i, d := range rows {
		out[i] = toDocument(d, sigs[d.ID])
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreateDocument menerima multipart (title, category, file).
func (h *Handler) CreateDocument(w http.ResponseWriter, r *http.Request) {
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
	data, err := io.ReadAll(io.LimitReader(file, maxDocBytes+1))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	doc, err := h.svc.Create(r.Context(), claims(r), r.FormValue("title"), r.FormValue("category"), hdr.Filename, data)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, toDocument(doc, nil))
}

func (h *Handler) respondDoc(w http.ResponseWriter, r *http.Request, id openapi_types.UUID) {
	doc, sigs, err := h.svc.Get(r.Context(), claims(r).OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toDocument(doc, sigs))
}

// GetDocument detail dokumen.
func (h *Handler) GetDocument(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	h.respondDoc(w, r, id)
}

// DeleteDocument hapus dokumen draft.
func (h *Handler) DeleteDocument(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	if err := h.svc.Delete(r.Context(), claims(r), id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// SetDocumentSigners atur penandatangan.
func (h *Handler) SetDocumentSigners(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.SetDocumentSignersRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if err := h.svc.SetSigners(r.Context(), claims(r), id, req.SignerUserIds); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	h.respondDoc(w, r, id)
}

// StartDocumentSigning mulai proses TTD.
func (h *Handler) StartDocumentSigning(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	if err := h.svc.StartSigning(r.Context(), claims(r), id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	h.respondDoc(w, r, id)
}

// SignDocument menandatangani.
func (h *Handler) SignDocument(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	doc, sigs, err := h.svc.Sign(r.Context(), claims(r), id, clientIP(r), r.UserAgent())
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toDocument(doc, sigs))
}

// DeclineDocument menolak menandatangani.
func (h *Handler) DeclineDocument(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.DeclineDocumentRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if strings.TrimSpace(req.Reason) == "" {
		httpx.Fail(w, r, httpx.Validation("Alasan wajib diisi", httpx.FieldError{Field: "reason", Message: "Wajib diisi"}))
		return
	}
	doc, sigs, err := h.svc.Decline(r.Context(), claims(r), id, strings.TrimSpace(req.Reason), clientIP(r), r.UserAgent())
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toDocument(doc, sigs))
}

func serveFile(w http.ResponseWriter, f db.File, rc io.ReadCloser) {
	defer rc.Close()
	kind := "attachment"
	if f.MimeType == mimePDF || f.MimeType == "image/png" || f.MimeType == "image/jpeg" {
		kind = "inline"
	}
	name := strings.ReplaceAll(f.OriginalName, `"`, "")
	w.Header().Set("Content-Type", f.MimeType)
	w.Header().Set("Content-Length", strconv.FormatInt(f.SizeBytes, 10))
	w.Header().Set("Content-Disposition", kind+`; filename="`+name+`"; filename*=UTF-8''`+url.PathEscape(f.OriginalName))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=0, must-revalidate")
	_, _ = io.Copy(w, rc)
}

// DownloadDocumentFile unduh berkas asli.
func (h *Handler) DownloadDocumentFile(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	f, rc, err := h.svc.OpenFile(r.Context(), claims(r).OrgID, id, false)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	serveFile(w, f, rc)
}

// DownloadSignedDocumentFile unduh berkas bertanda tangan.
func (h *Handler) DownloadSignedDocumentFile(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	f, rc, err := h.svc.OpenFile(r.Context(), claims(r).OrgID, id, true)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	serveFile(w, f, rc)
}

// ListDocumentSignatures daftar tanda tangan dokumen.
func (h *Handler) ListDocumentSignatures(w http.ResponseWriter, r *http.Request, id api.IdPath, p api.ListDocumentSignaturesParams) {
	page, limit := httpx.PageParams(r)
	sort := ""
	if p.Sort != nil {
		sort = *p.Sort
	}
	rows, total, err := h.svc.SignaturesPage(r.Context(), claims(r).OrgID, id, p.Q, sort, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.List(w, toSignatures(rows), httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// ListSignerCandidates calon penandatangan.
func (h *Handler) ListSignerCandidates(w http.ResponseWriter, r *http.Request, p api.ListSignerCandidatesParams) {
	page, limit := httpx.PageParams(r)
	sort := ""
	if p.Sort != nil {
		sort = *p.Sort
	}
	rows, total, err := h.svc.Candidates(r.Context(), claims(r).OrgID, p.Q, sort, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.SignerCandidate, len(rows))
	for i, u := range rows {
		out[i] = api.SignerCandidate{FullName: u.FullName, HasSignature: u.HasSignature, Role: api.Role(u.Role), UserId: u.ID}
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

func signatureInfo(f *db.File) api.SignatureInfo {
	if f == nil {
		return api.SignatureInfo{}
	}
	u := files.URL(*f)
	return api.SignatureInfo{HasSignature: true, Url: &u}
}

// UploadMySignature mengunggah gambar tanda tangan milik sendiri.
func (h *Handler) UploadMySignature(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		httpx.Fail(w, r, httpx.Validation("Body multipart tidak valid"))
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		httpx.Fail(w, r, httpx.Validation("Berkas wajib diisi", httpx.FieldError{Field: "file", Message: "Wajib diisi"}))
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxSignatureBytes+1))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	f, err := h.svc.UploadMySignature(r.Context(), claims(r), hdr.Filename, data)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, signatureInfo(&f))
}

// GetMySignature info tanda tangan sendiri.
func (h *Handler) GetMySignature(w http.ResponseWriter, r *http.Request) {
	f, err := h.svc.MySignature(r.Context(), claims(r))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, signatureInfo(f))
}

// VerifyDocument verifikasi publik berdasarkan kode.
func (h *Handler) VerifyDocument(w http.ResponseWriter, r *http.Request, code api.CodePath) {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if h.limiter.Blocked(host) {
		httpx.Fail(w, r, httpx.RateLimited("Terlalu banyak permintaan verifikasi; coba lagi sebentar lagi"))
		return
	}
	h.limiter.Fail(host)
	res, err := h.svc.Verify(r.Context(), code)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	row := res.Row
	st := api.DocumentStatus(row.Status)
	out := api.VerifyResult{Valid: res.Valid, VerifyCode: row.VerifyCode, Title: &row.Title, Status: &st, OrgName: &row.OrgName,
		CompletedAt: row.CompletedAt, SignedSha256: row.SignedSha256}
	if res.Sigs != nil {
		sigs := make([]api.PublicSignature, 0, len(res.Sigs))
		for _, s := range res.Sigs {
			if s.SignedAt != nil {
				sigs = append(sigs, api.PublicSignature{SignedAt: *s.SignedAt, SignerName: s.SignerName, StepOrder: int(s.StepOrder)})
			}
		}
		out.Signatures = &sigs
	}
	httpx.OK(w, out)
}
