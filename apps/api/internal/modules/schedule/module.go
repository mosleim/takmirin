// Package schedule: jadwal imam & khatib (modul masjid), rekap, tukar petugas, dan job pengingat H-1.
package schedule

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/schedule/api"
)

// Module adalah modul schedule.
type Module struct{}

// New membuat modul schedule.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "schedule" }

// Register memasang rute hasil generate.
func (*Module) Register(r chi.Router, d *app.Deps) {
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
