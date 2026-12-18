// Package site: halaman situs publik, profil/navigasi publik, dan bagan organisasi publik.
package site

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/site/api"
)

// Module adalah modul site.
type Module struct{}

// New membuat modul site.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "site" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
