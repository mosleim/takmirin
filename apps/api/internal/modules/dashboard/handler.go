package dashboard

import (
	"net/http"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/dashboard/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler dashboard.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

// GetDashboard data beranda sesuai izin dan modul aktif.
func (h *Handler) GetDashboard(w http.ResponseWriter, r *http.Request) {
	c, _ := pauth.FromContext(r.Context())
	out, err := h.svc.Get(r.Context(), c)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, out)
}
