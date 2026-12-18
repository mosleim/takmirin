// Package notifications: notifikasi in-app milik user dan langganan Web Push (VAPID).
package notifications

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/notifications/api"
)

// Module adalah modul notifications.
type Module struct{}

// New membuat modul notifications.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "notifications" }

// Register memasang rute hasil generate. Panic bila konfigurasi VAPID tidak valid (gagal cepat saat start).
func (*Module) Register(r chi.Router, d *app.Deps) {
	svc, err := NewService(d)
	if err != nil {
		panic(err)
	}
	api.HandlerWithOptions(&Handler{svc: svc}, api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
