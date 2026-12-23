// Package platform: API baca untuk pengelola layanan (mis. takmirin-cloud); aktif hanya bila PLATFORM_API_SECRET diisi.
package platform

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/platform/api"
)

// Module adalah modul platform.
type Module struct{}

// New membuat modul platform.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "platform" }

// Register memasang rute hasil generate. Bila fitur mati, router membalas 404 sebelum sampai ke sini.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
