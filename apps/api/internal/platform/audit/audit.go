// Package audit mencatat jejak tulis ke audit_logs di transaksi yang sama dengan perubahan datanya.
package audit

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"reflect"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/platform/auth"
)

// Aksi yang diizinkan CHECK audit_logs.action.
const (
	Create   = "create"
	Update   = "update"
	Delete   = "delete"
	Login    = "login"
	Logout   = "logout"
	Sign     = "sign"
	Decline  = "decline"
	Approve  = "approve"
	Reject   = "reject"
	Void     = "void"
	Publish  = "publish"
	Activate = "activate"
	Import   = "import"
	Export   = "export"
	Swap     = "swap"
	Confirm  = "confirm"
	Cancel   = "cancel"
	Other    = "other"
)

// Entry satu catatan audit. ActorID/OrgID hanya dipakai bila context belum memuat claims (mis. login).
type Entry struct {
	Action     string
	EntityType string
	EntityID   uuid.UUID // uuid.Nil -> NULL
	Summary    string
	Changes    map[string]any
	ActorID    uuid.UUID
	OrgID      uuid.UUID
}

type reqMeta struct{ ip, userAgent string }
type metaKey struct{}

// Middleware menyimpan ip & user-agent request di context agar Record dapat mengisinya.
func Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			host = r.RemoteAddr
		}
		ctx := context.WithValue(r.Context(), metaKey{}, reqMeta{ip: host, userAgent: r.UserAgent()})
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// Record menyisipkan satu baris audit memakai tx (transaksi domain yang sama).
func Record(ctx context.Context, tx pgx.Tx, e Entry) error {
	orgID, actorID := e.OrgID, e.ActorID
	if c, ok := auth.FromContext(ctx); ok {
		orgID, actorID = c.OrgID, c.UserID
	}
	if orgID == uuid.Nil {
		return fmt.Errorf("audit: org_id tidak diketahui (tidak ada claims dan Entry.OrgID kosong)")
	}
	var changes []byte
	if e.Changes != nil {
		b, err := json.Marshal(e.Changes)
		if err != nil {
			return fmt.Errorf("audit: changes: %w", err)
		}
		changes = b
	}
	var entityID, actor *uuid.UUID
	if e.EntityID != uuid.Nil {
		entityID = &e.EntityID
	}
	if actorID != uuid.Nil {
		actor = &actorID
	}
	meta, _ := ctx.Value(metaKey{}).(reqMeta)
	var ip *netip.Addr
	if a, err := netip.ParseAddr(meta.ip); err == nil {
		ip = &a
	}
	_, err := tx.Exec(ctx, `
INSERT INTO audit_logs (org_id, actor_user_id, actor_name, action, entity_type, entity_id, summary, changes, ip, user_agent, request_id)
VALUES ($1, $2, COALESCE((SELECT full_name FROM users WHERE id = $2 AND org_id = $1), ''), $3, $4, $5, $6, $7, $8, $9, $10)`,
		orgID, actor, e.Action, e.EntityType, entityID, e.Summary, changes, ip, meta.userAgent, middleware.GetReqID(ctx))
	if err != nil {
		return fmt.Errorf("audit: insert: %w", err)
	}
	return nil
}

// Diff membandingkan dua nilai (struct/map) lewat JSON dan mengembalikan {field: {"from":..., "to":...}}
// hanya untuk field yang berbeda. Hasil nil bila tidak ada perbedaan.
func Diff(oldV, newV any) map[string]any {
	o, n := toMap(oldV), toMap(newV)
	out := map[string]any{}
	for k, nv := range n {
		if ov, ok := o[k]; !ok || !reflect.DeepEqual(ov, nv) {
			out[k] = map[string]any{"from": o[k], "to": nv}
		}
	}
	for k, ov := range o {
		if _, ok := n[k]; !ok {
			out[k] = map[string]any{"from": ov, "to": nil}
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func toMap(v any) map[string]any {
	if v == nil {
		return map[string]any{}
	}
	b, err := json.Marshal(v)
	if err != nil {
		return map[string]any{}
	}
	m := map[string]any{}
	_ = json.Unmarshal(b, &m)
	return m
}
