//go:build example

// Contoh modul fiktif "things" yang mengompilasi pola di README.md. Tidak ikut build normal.
package platform

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/audit"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/notify"
	"github.com/takmirin/api/internal/platform/pdf"
	"github.com/takmirin/api/internal/platform/sanitize"
	"github.com/takmirin/api/internal/platform/seq"
)

type thingHandler struct{ d *app.Deps }

// Create: handler -> (service) -> tx + audit + penomoran + PDF + notifikasi.
func (h *thingHandler) Create(w http.ResponseWriter, r *http.Request) {
	c, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Fail(w, r, httpx.Unauthenticated("sesi tidak valid"))
		return
	}
	var body struct{ Title, HTML string }
	if err := httpx.Bind(r, &body); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	var number string
	err := h.d.Tx(r.Context(), func(tx pgx.Tx, q *db.Queries) error {
		n, err := seq.Next(r.Context(), tx, c.OrgID, seq.ScopeKey("global", "thing", ""), seq.PeriodKey("yearly", timeNow()))
		if err != nil {
			return err
		}
		if number, err = seq.FormatNumber("{NOMOR:3}/{TAHUN}", n, seq.NumberCtx{Date: timeNow()}); err != nil {
			return err
		}
		if _, err := h.d.PDF.HTMLToPDF(r.Context(), pdf.LetterLayout(pdf.OrgInfo{Name: "Org"}, nil, nil, sanitize.HTML(body.HTML)), pdf.Options{PageSize: "A4"}); err != nil {
			return err
		}
		if err := notify.Create(r.Context(), tx, notify.Notification{OrgID: c.OrgID, UserID: c.UserID, Type: "thing", Title: "Thing " + number}); err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, audit.Entry{Action: audit.Create, EntityType: "thing", EntityID: uuid.New(), Summary: "Membuat thing " + number})
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, map[string]string{"number": number})
}

var _ = context.Background

func timeNow() time.Time { return time.Now() }
