// Package lettersin: surat masuk, lampiran, dan disposisi.
package lettersin

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/lettersin/api"
)

// Module adalah modul lettersin.
type Module struct{}

// New membuat modul lettersin.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "lettersin" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
