// Package health: GET /health.
package health

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/health/api"
)

// Module adalah modul health.
type Module struct{}

// New membuat modul health.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "health" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
