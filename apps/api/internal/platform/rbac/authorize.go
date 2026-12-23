package rbac

import (
	"context"
	"net/http"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/routers"
	"github.com/getkin/kin-openapi/routers/gorillamux"
	"github.com/google/uuid"

	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Nilai khusus x-permission.
const (
	Public        = "public"
	Authenticated = "authenticated"
)

// ModuleChecker menjawab apakah modul aktif untuk organisasi (lihat platform/modules).
type ModuleChecker interface {
	Enabled(ctx context.Context, orgID uuid.UUID, key string) (bool, error)
}

// OpInfo metadata satu operasi spec.
type OpInfo struct {
	OperationID string
	Permission  string
	Module      string
	PathOrgSlug string // parameter path orgSlug; kosong bila operasi tidak memilikinya
}

// Resolver mencari operasi spec untuk sebuah request.
type Resolver struct{ router routers.Router }

// NewResolver membangun resolver dari spec.
func NewResolver(spec *openapi3.T) (*Resolver, error) {
	r, err := gorillamux.NewRouter(spec)
	if err != nil {
		return nil, err
	}
	return &Resolver{router: r}, nil
}

// Find mengembalikan info operasi; ok=false bila method+path tidak ada di spec.
func (rs *Resolver) Find(r *http.Request) (OpInfo, bool) {
	route, params, err := rs.router.FindRoute(r)
	if err != nil || route.Operation == nil {
		return OpInfo{}, false
	}
	info := OpInfo{OperationID: route.Operation.OperationID, PathOrgSlug: params["orgSlug"]}
	info.Permission, _ = route.Operation.Extensions["x-permission"].(string)
	info.Module, _ = route.Operation.Extensions["x-module"].(string)
	return info, true
}

// Authorize adalah middleware global: operasi tak dikenal -> 404; public -> lolos; authenticated -> wajib claims;
// selain itu wajib Can(role, permission); x-module -> 404 MODULE_DISABLED bila modul mati untuk org.
// Operasi publik ber-x-module tidak dicek di sini (org baru diketahui handler dari slug).
func Authorize(rs *Resolver, mods ModuleChecker) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			op, ok := rs.Find(r)
			if !ok {
				httpx.Fail(w, r, httpx.NotFound("Rute tidak ada di kontrak API"))
				return
			}
			if op.Permission == Public {
				next.ServeHTTP(w, r)
				return
			}
			claims, ok := auth.FromContext(r.Context())
			if !ok {
				httpx.Fail(w, r, httpx.Unauthenticated("Sesi tidak valid atau sudah berakhir"))
				return
			}
			if op.Permission != Authenticated && !Can(claims.Role, op.Permission) {
				httpx.Fail(w, r, httpx.Forbidden("Anda tidak memiliki izin untuk aksi ini"))
				return
			}
			if op.Module != "" {
				on, err := mods.Enabled(r.Context(), claims.OrgID, op.Module)
				if err != nil {
					httpx.Fail(w, r, err)
					return
				}
				if !on {
					httpx.Fail(w, r, httpx.ModuleDisabled(op.Module))
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}
