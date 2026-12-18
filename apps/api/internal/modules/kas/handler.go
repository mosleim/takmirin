package kas

import (
	"net/http"
	"strconv"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/kas/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler kas.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

// ListCashTransactions daftar transaksi dengan saldo berjalan.
func (h *Handler) ListCashTransactions(w http.ResponseWriter, r *http.Request, params api.ListCashTransactionsParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.List(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.List(w, rows, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreateCashTransaction mencatat transaksi.
func (h *Handler) CreateCashTransaction(w http.ResponseWriter, r *http.Request) {
	var req api.CreateCashTransactionRequest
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

// GetCashTransaction detail transaksi.
func (h *Handler) GetCashTransaction(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Get(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// UpdateCashTransaction ubah transaksi.
func (h *Handler) UpdateCashTransaction(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateCashTransactionRequest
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

// DeleteCashTransaction hapus transaksi.
func (h *Handler) DeleteCashTransaction(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Delete(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// GetCashSummary ringkasan saldo dan bulan berjalan.
func (h *Handler) GetCashSummary(w http.ResponseWriter, r *http.Request) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Summary(r.Context(), c.OrgID)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// GetCashReport laporan kas.
func (h *Handler) GetCashReport(w http.ResponseWriter, r *http.Request, p api.GetCashReportParams) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Report(r.Context(), c.OrgID, reportQuery{Period: p.Period, Date: p.Date, Month: p.Month, Year: p.Year})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// DownloadCashReportPdf laporan kas PDF.
func (h *Handler) DownloadCashReportPdf(w http.ResponseWriter, r *http.Request, p api.DownloadCashReportPdfParams) {
	c, _ := pauth.FromContext(r.Context())
	data, name, err := h.svc.ReportPDF(r.Context(), c.OrgID, reportQuery{Period: p.Period, Date: p.Date, Month: p.Month, Year: p.Year})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.Header().Set("Content-Disposition", `inline; filename="`+name+`"`)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-store")
	_, _ = w.Write(data)
}

// GetPublicCashReport laporan publik.
func (h *Handler) GetPublicCashReport(w http.ResponseWriter, r *http.Request, orgSlug api.OrgSlug, p api.GetPublicCashReportParams) {
	q := reportQuery{Period: api.Monthly, Date: p.Date, Month: p.Month, Year: p.Year}
	if p.Period != nil {
		q.Period = *p.Period
	}
	out, err := h.svc.PublicReport(r.Context(), orgSlug, q)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	httpx.OK(w, out)
}
