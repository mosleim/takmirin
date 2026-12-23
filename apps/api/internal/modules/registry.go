// Package modules mendaftarkan semua modul backend (satu paket per tag OpenAPI).
package modules

import (
	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/audit"
	"github.com/takmirin/api/internal/modules/auth"
	"github.com/takmirin/api/internal/modules/dashboard"
	"github.com/takmirin/api/internal/modules/documents"
	"github.com/takmirin/api/internal/modules/donors"
	"github.com/takmirin/api/internal/modules/files"
	"github.com/takmirin/api/internal/modules/health"
	"github.com/takmirin/api/internal/modules/kajian"
	"github.com/takmirin/api/internal/modules/kas"
	"github.com/takmirin/api/internal/modules/lettersin"
	"github.com/takmirin/api/internal/modules/lettersout"
	"github.com/takmirin/api/internal/modules/members"
	"github.com/takmirin/api/internal/modules/notifications"
	"github.com/takmirin/api/internal/modules/organization"
	"github.com/takmirin/api/internal/modules/platform"
	"github.com/takmirin/api/internal/modules/schedule"
	"github.com/takmirin/api/internal/modules/signup"
	"github.com/takmirin/api/internal/modules/site"
	"github.com/takmirin/api/internal/modules/structure"
	"github.com/takmirin/api/internal/modules/users"
)

// Module adalah kontrak setiap modul.
type Module interface {
	Name() string
	Register(r chi.Router, d *app.Deps)
}

// All mengembalikan 20 modul sesuai daftar tag di 00-OVERVIEW §4.
func All() []Module {
	return []Module{
		health.New(), auth.New(), users.New(), organization.New(), files.New(), structure.New(),
		members.New(), lettersin.New(), documents.New(), audit.New(), lettersout.New(), site.New(),
		schedule.New(), kajian.New(), notifications.New(), kas.New(), donors.New(), dashboard.New(),
		signup.New(), platform.New(),
	}
}

// RegisterAll memasang semua modul ke router.
func RegisterAll(r chi.Router, d *app.Deps) {
	for _, m := range All() {
		m.Register(r, d)
	}
}
