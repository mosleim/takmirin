// Package dashboard: data beranda per role dan modul aktif (read-only lewat sqlc, tanpa mengimpor modul lain).
package dashboard

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/dashboard/api"
)

// Module adalah modul dashboard.
type Module struct{}

// New membuat modul dashboard.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "dashboard" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
