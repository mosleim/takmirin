package donors

import (
	"net/http"
	"strconv"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/donors/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler donors.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

func respond(w http.ResponseWriter, r *http.Request, out any, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

func respondList[T any](w http.ResponseWriter, r *http.Request, rows []T, total int64, page, limit int, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.List(w, rows, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

func respondNoContent(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// ---- donatur ----

// ListDonors daftar donatur.
func (h *Handler) ListDonors(w http.ResponseWriter, r *http.Request, p api.ListDonorsParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.ListDonors(r.Context(), c, p, page, limit)
	respondList(w, r, rows, total, page, limit, err)
}

// CreateDonor membuat donatur.
func (h *Handler) CreateDonor(w http.ResponseWriter, r *http.Request) {
	var req api.CreateDonorRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.CreateDonor(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, out)
}

// GetDonor detail donatur.
func (h *Handler) GetDonor(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.GetDonor(r.Context(), c, id)
	respond(w, r, out, err)
}

// UpdateDonor ubah donatur.
func (h *Handler) UpdateDonor(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateDonorRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.UpdateDonor(r.Context(), c, id, req)
	respond(w, r, out, err)
}

// DeleteDonor hapus donatur.
func (h *Handler) DeleteDonor(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	respondNoContent(w, r, h.svc.DeleteDonor(r.Context(), c, id))
}

// ---- donasi ----

// ListDonations daftar donasi.
func (h *Handler) ListDonations(w http.ResponseWriter, r *http.Request, p api.ListDonationsParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.ListDonations(r.Context(), c, p, page, limit)
	respondList(w, r, rows, total, page, limit, err)
}

// CreateDonation catat donasi.
func (h *Handler) CreateDonation(w http.ResponseWriter, r *http.Request) {
	var req api.CreateDonationRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.CreateDonation(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, out)
}

// GetDonation detail donasi.
func (h *Handler) GetDonation(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.GetDonation(r.Context(), c, id)
	respond(w, r, out, err)
}

// UpdateDonation ubah donasi.
func (h *Handler) UpdateDonation(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateDonationRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.UpdateDonation(r.Context(), c, id, req)
	respond(w, r, out, err)
}

// DeleteDonation hapus donasi.
func (h *Handler) DeleteDonation(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	respondNoContent(w, r, h.svc.DeleteDonation(r.Context(), c, id))
}

// ConfirmDonation konfirmasi pending -> received.
func (h *Handler) ConfirmDonation(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.ConfirmDonationRequest
	if r.ContentLength != 0 {
		if err := httpx.Bind(r, &req); err != nil {
			httpx.Fail(w, r, err)
			return
		}
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.ConfirmDonation(r.Context(), c, id, req)
	respond(w, r, out, err)
}

// CancelDonation batalkan donasi pending.
func (h *Handler) CancelDonation(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.CancelDonation(r.Context(), c, id)
	respond(w, r, out, err)
}

// DownloadDonationReceipt kwitansi PDF.
func (h *Handler) DownloadDonationReceipt(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	data, name, err := h.svc.ReceiptPDF(r.Context(), c.OrgID, id)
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

// ---- donasi rutin ----

// ListDonationPlans daftar donasi rutin.
func (h *Handler) ListDonationPlans(w http.ResponseWriter, r *http.Request, p api.ListDonationPlansParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.ListPlans(r.Context(), c, p, page, limit)
	respondList(w, r, rows, total, page, limit, err)
}

// CreateDonationPlan buat donasi rutin.
func (h *Handler) CreateDonationPlan(w http.ResponseWriter, r *http.Request) {
	var req api.CreateDonationPlanRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.CreatePlan(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, out)
}

// UpdateDonationPlan ubah donasi rutin.
func (h *Handler) UpdateDonationPlan(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateDonationPlanRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.UpdatePlan(r.Context(), c, id, req)
	respond(w, r, out, err)
}

// DeleteDonationPlan hapus donasi rutin.
func (h *Handler) DeleteDonationPlan(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	respondNoContent(w, r, h.svc.DeletePlan(r.Context(), c, id))
}
