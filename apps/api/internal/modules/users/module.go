// Package users: manajemen akun pengguna organisasi.
package users

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/users/api"
)

// Module adalah modul users.
type Module struct{}

// New membuat modul users.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "users" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
