package schedule

import (
	"net/http"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/schedule/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler schedule.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

// ListSchedules daftar jadwal.
func (h *Handler) ListSchedules(w http.ResponseWriter, r *http.Request, params api.ListSchedulesParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.List(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.List(w, rows, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreateSchedule membuat jadwal.
func (h *Handler) CreateSchedule(w http.ResponseWriter, r *http.Request) {
	var req api.CreateScheduleRequest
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

// GetScheduleRecap rekap bulanan.
func (h *Handler) GetScheduleRecap(w http.ResponseWriter, r *http.Request, params api.GetScheduleRecapParams) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Recap(r.Context(), c.OrgID, params.Month)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// DeleteSchedule hapus jadwal.
func (h *Handler) DeleteSchedule(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Delete(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// GetSchedule detail jadwal.
func (h *Handler) GetSchedule(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Get(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// UpdateSchedule ubah jadwal.
func (h *Handler) UpdateSchedule(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateScheduleRequest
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

// SwapScheduleAssignee tukar petugas.
func (h *Handler) SwapScheduleAssignee(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.SwapScheduleRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Swap(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}

// GetPublicSchedules jadwal publik bulanan.
func (h *Handler) GetPublicSchedules(w http.ResponseWriter, r *http.Request, orgSlug api.OrgSlug, params api.GetPublicSchedulesParams) {
	out, err := h.svc.PublicSchedules(r.Context(), orgSlug, params.Month)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	httpx.OK(w, out)
}
