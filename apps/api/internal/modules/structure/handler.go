package structure

import (
	"encoding/json"
	"io"
	"net/http"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/structure/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler structure.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

// bindPresent men-decode body ke v sekaligus mengembalikan kunci yang hadir (membedakan `null` dari tidak dikirim).
func bindPresent(r *http.Request, v any) (map[string]json.RawMessage, error) {
	b, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, httpx.Validation("Body JSON tidak valid")
	}
	if err := json.Unmarshal(b, v); err != nil {
		return nil, httpx.Validation("Body JSON tidak valid")
	}
	var keys map[string]json.RawMessage
	_ = json.Unmarshal(b, &keys)
	return keys, nil
}

// ---- periode

// ListPeriods daftar periode.
func (h *Handler) ListPeriods(w http.ResponseWriter, r *http.Request, params api.ListPeriodsParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.ListPeriods(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.Period, len(rows))
	for i, p := range rows {
		out[i] = toPeriod(p)
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreatePeriod membuat periode.
func (h *Handler) CreatePeriod(w http.ResponseWriter, r *http.Request) {
	var req api.CreatePeriodRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.CreatePeriod(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, toPeriod(p))
}

// GetPeriod satu periode.
func (h *Handler) GetPeriod(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.GetPeriod(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toPeriod(p))
}

// UpdatePeriod ubah periode.
func (h *Handler) UpdatePeriod(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdatePeriodRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.UpdatePeriod(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toPeriod(p))
}

// DeletePeriod hapus periode (hanya bila tanpa jabatan).
func (h *Handler) DeletePeriod(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.DeletePeriod(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// ActivatePeriod mengaktifkan periode dan menonaktifkan yang lain.
func (h *Handler) ActivatePeriod(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.ActivatePeriod(r.Context(), c, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toPeriod(p))
}

// ---- jabatan

// ListPositions daftar jabatan (datar atau pohon).
func (h *Handler) ListPositions(w http.ResponseWriter, r *http.Request, params api.ListPositionsParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, meta, err := h.svc.ListPositions(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.List(w, rows, meta)
}

// CreatePosition membuat jabatan.
func (h *Handler) CreatePosition(w http.ResponseWriter, r *http.Request) {
	var req api.CreatePositionRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.CreatePosition(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, p)
}

// GetPosition satu jabatan.
func (h *Handler) GetPosition(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.GetPosition(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, p)
}

// UpdatePosition ubah jabatan (parent_id: null memindahkan ke akar).
func (h *Handler) UpdatePosition(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdatePositionRequest
	keys, err := bindPresent(r, &req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	_, parentSet := keys["parent_id"]
	c, _ := pauth.FromContext(r.Context())
	p, err := h.svc.UpdatePosition(r.Context(), c, id, req, parentSet)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, p)
}

// DeletePosition hapus jabatan (tanpa anak dan tanpa penugasan aktif).
func (h *Handler) DeletePosition(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.DeletePosition(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// ---- penugasan

// CreateAssignment menetapkan pemegang jabatan.
func (h *Handler) CreateAssignment(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.CreateAssignmentRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	a, err := h.svc.CreateAssignment(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, toAssignment(a))
}

// UpdateAssignment ubah penetapan (end_date mengakhiri; null membuka kembali).
func (h *Handler) UpdateAssignment(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateAssignmentRequest
	keys, err := bindPresent(r, &req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	_, endSet := keys["end_date"]
	c, _ := pauth.FromContext(r.Context())
	a, err := h.svc.UpdateAssignment(r.Context(), c, id, req, endSet)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toAssignment(a))
}

// DeleteAssignment hapus penetapan.
func (h *Handler) DeleteAssignment(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.DeleteAssignment(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// ---- bagan

// GetOrgChart pohon jabatan + pemegang untuk satu periode (default periode aktif).
func (h *Handler) GetOrgChart(w http.ResponseWriter, r *http.Request, params api.GetOrgChartParams) {
	c, _ := pauth.FromContext(r.Context())
	chart, err := h.svc.OrgChart(r.Context(), c.OrgID, params.PeriodId)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, chart)
}
