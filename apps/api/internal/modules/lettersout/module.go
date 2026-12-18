// Package lettersout: templat surat, surat keluar (alur draft-review-signing-published), penomoran atomik, dan PDF.
package lettersout

import (
	"sync"

	"github.com/go-chi/chi/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/modules/documents"
	"github.com/takmirin/api/internal/modules/lettersout/api"
)

// Module adalah modul lettersout.
type Module struct{}

// New membuat modul lettersout.
func New() *Module { return &Module{} }

// Name nama tag modul.
func (*Module) Name() string { return "lettersout" }

var hooksOnce sync.Once

// Register memasang rute hasil generate dan hook dokumen (sekali per proses).
func (*Module) Register(r chi.Router, d *app.Deps) {
	hooksOnce.Do(func() {
		documents.RegisterCompletionHook(onDocumentCompleted)
		documents.RegisterDeclinedHook(onDocumentDeclined)
	})
	api.HandlerWithOptions(NewHandler(d), api.ChiServerOptions{BaseRouter: r, BaseURL: "/api/v1"})
}
