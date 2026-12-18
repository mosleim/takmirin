package notifications

import (
	"net/http"

	"github.com/takmirin/api/internal/modules/notifications/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

var _ api.ServerInterface = (*Handler)(nil)

// ListNotifications daftar notifikasi saya.
func (h *Handler) ListNotifications(w http.ResponseWriter, r *http.Request, params api.ListNotificationsParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.List(r.Context(), c, params.UnreadOnly != nil && *params.UnreadOnly, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.List(w, rows, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// MarkNotificationRead tandai satu dibaca.
func (h *Handler) MarkNotificationRead(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	n, err := h.svc.MarkRead(r.Context(), c, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, n)
}

// MarkAllNotificationsRead tandai semua dibaca.
func (h *Handler) MarkAllNotificationsRead(w http.ResponseWriter, r *http.Request) {
	c, _ := pauth.FromContext(r.Context())
	n, err := h.svc.MarkAllRead(r.Context(), c)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, api.UpdatedCount{Updated: int(n)})
}

// GetPushPublicKey kunci publik VAPID.
func (h *Handler) GetPushPublicKey(w http.ResponseWriter, _ *http.Request) {
	httpx.OK(w, api.PushPublicKey{PublicKey: h.svc.PublicKey()})
}

// SubscribePush daftarkan langganan.
func (h *Handler) SubscribePush(w http.ResponseWriter, r *http.Request) {
	var req api.SubscribePushRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Subscribe(r.Context(), c, req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, api.OkResult{Ok: true})
}

// UnsubscribePush hapus langganan.
func (h *Handler) UnsubscribePush(w http.ResponseWriter, r *http.Request) {
	var req api.UnsubscribePushRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Unsubscribe(r.Context(), c, req.Endpoint); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}
