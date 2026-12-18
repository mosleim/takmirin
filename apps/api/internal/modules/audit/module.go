// Package audit: pembacaan log audit (hanya baca; penulisan lewat platform/audit).
package audit

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/audit/api"
)

// Module adalah modul audit.
type Module struct{}

// New membuat modul audit.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "audit" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
