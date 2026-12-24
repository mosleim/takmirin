// Package orgaccess menegakkan status akses organisasi yang diatur pengelola layanan lewat API platform.
package orgaccess

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/config"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/rbac"
	"github.com/takmirin/api/internal/platform/tenant"
)

// Nilai access yang membatasi; full dan warning tidak membatasi apa pun.
const (
	readonly = "readonly"
	blocked  = "blocked"
)

// Operasi yang tidak menyentuh data organisasi, atau bukan atas nama organisasi: tidak pernah dibatasi.
var exempt = map[string]bool{
	"getHealth": true, "getCsrf": true, "getAuthConfig": true, "logout": true,
	"checkSignupSlug": true, "createSignup": true, "verifySignup": true,
}

// Perubahan yang tetap boleh saat hanya baca: masuk, menyegarkan sesi, dan urusan kata sandi.
var allowedWhenReadonly = map[string]bool{
	"login": true, "refreshSession": true, "changePassword": true, "forgotPassword": true, "resetPassword": true,
}

// Middleware dipasang setelah tenant.Middleware dan sebelum rbac.Authorize. Status dibaca tiap permintaan agar
// perubahan langsung berlaku, juga pada sesi yang sedang berjalan.
func Middleware(cfg config.Config, rs *rbac.Resolver, q *db.Queries) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			op, known := rs.Find(r)
			if !known || exempt[op.OperationID] || strings.HasPrefix(r.URL.Path, "/api/v1/platform/") {
				next.ServeHTTP(w, r)
				return
			}
			access, err := lookup(r.Context(), cfg, q, op.PathOrgSlug)
			if err != nil {
				httpx.Fail(w, r, err)
				return
			}
			switch {
			case access == blocked:
				httpx.Fail(w, r, httpx.OrgBlocked())
			case access == readonly && writes(r.Method) && !allowedWhenReadonly[op.OperationID]:
				httpx.Fail(w, r, httpx.OrgReadonly())
			default:
				next.ServeHTTP(w, r)
			}
		})
	}
}

func writes(method string) bool {
	return method != http.MethodGet && method != http.MethodHead && method != http.MethodOptions
}

// lookup membaca akses organisasi permintaan: {orgSlug} di path, lalu sesi, lalu host, lalu (mode satu domain)
// organisasi bawaan. Tanpa organisasi = tidak ada pembatasan.
func lookup(ctx context.Context, cfg config.Config, q *db.Queries, pathSlug string) (string, error) {
	var access string
	var err error
	claims, signedIn := auth.FromContext(ctx)
	host, hasHost := tenant.FromContext(ctx)
	switch {
	case pathSlug != "":
		var row db.GetOrganizationAccessBySlugRow
		row, err = q.GetOrganizationAccessBySlug(ctx, pathSlug)
		access = row.Access
	case signedIn || hasHost:
		id := host.ID
		if signedIn {
			id = claims.OrgID
		}
		var row db.GetOrganizationAccessRow
		row, err = q.GetOrganizationAccess(ctx, id)
		access = row.Access
	case cfg.BaseDomain == "":
		var row db.GetOrganizationAccessBySlugRow
		row, err = q.GetOrganizationAccessBySlug(ctx, cfg.DefaultOrgSlug)
		access = row.Access
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return access, err
}
