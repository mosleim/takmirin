// Package members: data anggota, foto, dan impor CSV.
package members

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/members/api"
)

// Module adalah modul members.
type Module struct{}

// New membuat modul members.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "members" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
