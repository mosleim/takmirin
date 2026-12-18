package health

import (
	"context"
	"net/http"
	"time"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/health/api"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ d *app.Deps }

// NewHandler membuat handler health.
func NewHandler(d *app.Deps) *Handler { return &Handler{d: d} }

var _ api.ServerInterface = (*Handler)(nil)

// GetHealth: ping DB, balas status.
func (h *Handler) GetHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := h.d.Pool.Ping(ctx); err != nil {
		h.d.Log.Error().Err(err).Msg("health: db ping gagal")
		httpx.Fail(w, r, &httpx.AppError{Status: http.StatusServiceUnavailable, Code: httpx.CodeInternal, Title: "Database unavailable", Err: err})
		return
	}
	httpx.OK(w, api.Health{Status: "ok", Db: "ok", Version: h.d.Cfg.Version})
}
