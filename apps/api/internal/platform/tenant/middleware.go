package tenant

import (
	"context"
	"errors"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/config"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/rbac"
)

// Org adalah organisasi yang dipilih oleh host permintaan. Slug berasal dari baris database, bukan dari header Host.
type Org struct {
	ID   uuid.UUID
	Slug string
}

type ctxKey struct{}

// FromContext mengambil organisasi host; ok=false di mode satu domain atau bila host tidak punya organisasi.
func FromContext(ctx context.Context) (Org, bool) {
	o, ok := ctx.Value(ctxKey{}).(Org)
	return o, ok
}

// Slug adalah organisasi untuk permintaan ini: DEFAULT_ORG_SLUG di mode satu domain, organisasi host di mode
// subdomain. Di mode subdomain tidak pernah jatuh ke DEFAULT_ORG_SLUG.
func Slug(ctx context.Context, cfg config.Config) (string, error) {
	if cfg.BaseDomain == "" {
		return cfg.DefaultOrgSlug, nil
	}
	if o, ok := FromContext(ctx); ok {
		return o.Slug, nil
	}
	return "", httpx.OrgNotFound()
}

// Middleware menentukan organisasi dari header Host (X-Forwarded-Host tidak dipakai) dan mengikat permintaan
// padanya. Dipasang setelah auth.Authenticate dan sebelum rbac.Authorize. Tanpa BASE_DOMAIN tidak berbuat apa-apa.
//
// Sesi organisasi lain dibuang (rbac membalas 401), /public/{orgSlug} organisasi lain dibalas 404, dan operasi
// yang butuh organisasi pada host tanpa organisasi dibalas 404 ORG_NOT_FOUND.
func Middleware(cfg config.Config, rs *rbac.Resolver, q *db.Queries) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		if cfg.BaseDomain == "" {
			return next
		}
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			op, known := rs.Find(r)
			// Rute di luar kontrak dibalas 404 oleh rbac; health check tidak bergantung pada host.
			if !known || op.OperationID == "getHealth" {
				next.ServeHTTP(w, r)
				return
			}
			org, found, err := lookup(r.Context(), cfg, q, r.Host)
			if err != nil {
				httpx.Fail(w, r, err)
				return
			}
			if !found && (op.Permission != rbac.Public || op.PathOrgSlug != "") {
				httpx.Fail(w, r, httpx.OrgNotFound())
				return
			}
			if found && op.PathOrgSlug != "" && op.PathOrgSlug != org.Slug {
				httpx.Fail(w, r, httpx.NotFound("Situs tidak ditemukan"))
				return
			}
			ctx := r.Context()
			if c, ok := auth.FromContext(ctx); ok && (!found || c.OrgID != org.ID) {
				ctx = auth.WithoutClaims(ctx)
			}
			if found {
				ctx = context.WithValue(ctx, ctxKey{}, org)
			}
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// lookup mencari organisasi aktif milik host.
func lookup(ctx context.Context, cfg config.Config, q *db.Queries, host string) (Org, bool, error) {
	label, ok := Label(host, cfg.BaseDomain)
	if !ok {
		return Org{}, false, nil
	}
	o, err := q.GetOrganizationBySlug(ctx, label)
	if errors.Is(err, pgx.ErrNoRows) {
		return Org{}, false, nil
	}
	if err != nil {
		return Org{}, false, err
	}
	return Org{ID: o.ID, Slug: o.Slug}, true, nil
}
