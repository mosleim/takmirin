// Package kajian: kajian (modul masjid) — CRUD, poster, materi, kehadiran, dan daftar publik.
package kajian

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/kajian/api"
)

// Module adalah modul kajian.
type Module struct{}

// New membuat modul kajian.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "kajian" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
