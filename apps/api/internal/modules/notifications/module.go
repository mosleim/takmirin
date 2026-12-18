// Package notifications: stub kerangka (tugas 01). Diisi oleh tugas pemilik modul ini.
package notifications

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
)

// Module adalah modul notifications.
type Module struct{}

// New membuat modul notifications.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "notifications" }

// Register memasang rute. Kosong sampai tag ini punya operasi di openapi.yaml.
// Setelah ada: panggil api.HandlerWithOptions (paket hasil generate) di sini, jangan r.Get/r.Post manual.
func (*Module) Register(_ chi.Router, _ *app.Deps) {}
