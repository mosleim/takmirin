// Package organization: profil organisasi, pengaturan (kop, penomoran, zona waktu, Ramadan) dan modul opsional.
package organization

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/organization/api"
)

// Module adalah modul organization.
type Module struct{}

// New membuat modul organization.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "organization" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
