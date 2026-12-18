// Package files: unggah/unduh/hapus berkas dan Service bersama untuk modul lain.
package files

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/files/api"
)

// Module adalah modul files.
type Module struct{}

// New membuat modul files.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "files" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
