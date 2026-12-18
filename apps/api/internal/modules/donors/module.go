// Package donors: donatur, donasi (konfirmasi, kwitansi, privasi "Hamba Allah"), dan donasi rutin (job).
package donors

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/donors/api"
)

// Module adalah modul donors.
type Module struct{}

// New membuat modul donors.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "donors" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
