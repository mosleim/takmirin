// Package kas: kas masjid — transaksi, saldo berjalan, ringkasan, laporan (JSON/PDF/publik), dan API untuk donors.
package kas

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/kas/api"
)

// Module adalah modul kas.
type Module struct{}

// New membuat modul kas.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "kas" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
