// Package signup: pendaftaran organisasi mandiri (endpoint publik, dipanggil halaman depan).
package signup

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/signup/api"
)

// Module adalah modul signup.
type Module struct{}

// New membuat modul signup.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "signup" }

// Register memasang rute hasil generate. Rute selalu terpasang; bila pendaftaran mati, router membalas 404
// sebelum sampai ke sini.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
