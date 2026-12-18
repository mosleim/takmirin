// Package auth: modul sesi (login, refresh, logout, me, ganti sandi).
package auth

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/auth/api"
)

// Module adalah modul auth.
type Module struct{}

// New membuat modul auth.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "auth" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
