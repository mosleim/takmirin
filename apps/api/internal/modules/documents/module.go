// Package documents: dokumen, tanda tangan berjenjang, Lembar Pengesahan, dan verifikasi publik.
package documents

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/documents/api"
)

// Module adalah modul documents.
type Module struct{}

// New membuat modul documents.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "documents" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
