// Package structure: periode kepengurusan, jabatan (pohon), penugasan, dan bagan organisasi.
package structure

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/structure/api"
)

// Module adalah modul structure.
type Module struct{}

// New membuat modul structure.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "structure" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
