package audit

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"
	_ "time/tzdata" // zona waktu org tersedia walau image runtime tanpa tzdata

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/audit/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ d *app.Deps }

// NewHandler membuat handler audit.
func NewHandler(d *app.Deps) *Handler { return &Handler{d: d} }

var _ api.ServerInterface = (*Handler)(nil)

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func toLog(l db.AuditLog) api.AuditLog {
	out := api.AuditLog{Action: api.AuditAction(l.Action), ActorName: l.ActorName, ActorUserId: l.ActorUserID, CreatedAt: l.CreatedAt,
		EntityId: l.EntityID, EntityType: l.EntityType, Id: l.ID, RequestId: l.RequestID, Summary: l.Summary, UserAgent: l.UserAgent}
	if l.Ip != nil {
		s := l.Ip.String()
		out.Ip = &s
	}
	if len(l.Changes) > 0 {
		m := map[string]interface{}{}
		if json.Unmarshal(l.Changes, &m) == nil {
			out.Changes = &m
		}
	}
	return out
}

// ListAuditLogs daftar log audit org (urut terbaru lebih dulu).
func (h *Handler) ListAuditLogs(w http.ResponseWriter, r *http.Request, p api.ListAuditLogsParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	sort := ""
	if p.Sort != nil {
		sort = *p.Sort
		if sort != "created_at" && sort != "-created_at" {
			httpx.Fail(w, r, httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan created_at atau -created_at"}))
			return
		}
	}
	loc := time.FixedZone("WIB", 7*3600)
	if st, err := h.d.Q.GetOrganizationSettings(r.Context(), c.OrgID); err == nil {
		if l, err := time.LoadLocation(st.Timezone); err == nil {
			loc = l
		}
	}
	day := func(d time.Time, plus int) *time.Time {
		t := time.Date(d.Year(), d.Month(), d.Day()+plus, 0, 0, 0, 0, loc)
		return &t
	}
	arg := db.ListAuditLogsParams{OrgID: c.OrgID, EntityType: p.EntityType, EntityID: p.EntityId, ActorUserID: p.ActorUserId, Sort: sort}
	if p.Action != nil {
		a := string(*p.Action)
		arg.Action = &a
	}
	if p.From != nil {
		arg.FromTs = day(p.From.Time, 0)
	}
	if p.To != nil {
		arg.ToTs = day(p.To.Time, 1) // inklusif: sampai akhir hari "to"
	}
	if p.Q != nil && strings.TrimSpace(*p.Q) != "" {
		e := escapeLike(strings.TrimSpace(*p.Q))
		arg.Q = &e
	}
	total, err := h.d.Q.CountAuditLogs(r.Context(), db.CountAuditLogsParams{OrgID: arg.OrgID, EntityType: arg.EntityType, EntityID: arg.EntityID,
		ActorUserID: arg.ActorUserID, Action: arg.Action, FromTs: arg.FromTs, ToTs: arg.ToTs, Q: arg.Q})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	arg.RowLimit, arg.RowOffset = int32(limit), int32((page-1)*limit)
	rows, err := h.d.Q.ListAuditLogs(r.Context(), arg)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.AuditLog, len(rows))
	for i, l := range rows {
		out[i] = toLog(l)
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}
