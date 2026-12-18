package server_test

import (
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/rbac"
	"github.com/takmirin/api/internal/platform/testutil"
	"github.com/takmirin/api/internal/spec"
)

// pendingTags: tag yang belum diimplementasikan (balas 501). Perkecil daftar ini saat modul selesai.
var pendingTags = map[string]bool{
	"structure": true, "members": true, "lettersin": true, "documents": true, "audit": true, "lettersout": true,
	"site": true, "schedule": true, "kajian": true, "notifications": true, "kas": true, "donors": true, "dashboard": true,
}

type op struct {
	method, path string
	op           *openapi3.Operation
}

func specOps(t *testing.T) []op {
	doc, err := spec.Load()
	require.NoError(t, err)
	var out []op
	for path, item := range doc.Paths.Map() {
		for m, o := range item.Operations() {
			out = append(out, op{m, path, o})
		}
	}
	return out
}

func TestEveryOperationHasPermission(t *testing.T) {
	valid := map[string]bool{rbac.Public: true, rbac.Authenticated: true}
	for _, p := range rbac.AllPermissions {
		valid[p] = true
	}
	for _, o := range specOps(t) {
		perm, _ := o.op.Extensions["x-permission"].(string)
		require.True(t, valid[perm], "%s %s: x-permission %q tidak valid", o.method, o.path, perm)
		if m, ok := o.op.Extensions["x-module"].(string); ok {
			require.Equal(t, "masjid", m, "%s %s", o.method, o.path)
		}
		require.Len(t, o.op.Tags, 1, "%s %s", o.method, o.path)
	}
}

func TestRoutesMatchSpec(t *testing.T) {
	env := testutil.NewTestEnv(t)
	mounted := map[string]bool{}
	require.NoError(t, chi.Walk(env.Router.(chi.Routes), func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		mounted[method+" "+strings.TrimSuffix(strings.TrimPrefix(route, "/api/v1"), "/")] = true
		return nil
	}))
	inSpec := map[string]bool{}
	for _, o := range specOps(t) {
		key := o.method + " " + o.path
		inSpec[key] = true
		if pendingTags[o.op.Tags[0]] {
			require.False(t, mounted[key], "%s sudah ter-mount: hapus tag %q dari pendingTags", key, o.op.Tags[0])
			continue
		}
		require.True(t, mounted[key], "operasi spec tanpa handler: %s", key)
	}
	for k := range mounted {
		require.True(t, inSpec[k], "rute ter-mount tidak ada di spec: %s", k)
	}
}

var paramRe = regexp.MustCompile(`\{[^}]+\}`)

func TestRBACMatrix(t *testing.T) {
	env := testutil.NewTestEnv(t)
	clients := map[string]*testutil.Client{}
	for _, r := range rbac.Roles {
		clients[r], _ = env.LoginAs(r)
	}
	anon := env.NewClient()
	anon.GET("/auth/csrf") // cookie CSRF agar request anonim lolos CSRF dan diuji oleh Authorize
	for _, o := range specOps(t) {
		perm, _ := o.op.Extensions["x-permission"].(string)
		path := paramRe.ReplaceAllStringFunc(o.path, func(p string) string {
			if p == "{key}" {
				return "masjid"
			}
			return uuid.NewString()
		})
		pending := pendingTags[o.op.Tags[0]]
		hasBody := o.op.RequestBody != nil
		if perm == rbac.Public || o.op.OperationID == "logout" { // logout mengakhiri sesi klien; diuji di modul auth
			continue
		}
		// tanpa sesi -> 401
		r := anon.Do(o.method, path, nil)
		require.Equal(t, http.StatusUnauthorized, r.Code, "anon %s %s", o.method, o.path)
		for _, role := range rbac.Roles {
			r := clients[role].Do(o.method, path, nil)
			label := role + " " + o.method + " " + o.path
			if perm != rbac.Authenticated && !rbac.Can(role, perm) {
				require.Equal(t, http.StatusForbidden, r.Code, label)
				continue
			}
			require.NotEqual(t, http.StatusForbidden, r.Code, label)
			require.NotEqual(t, http.StatusUnauthorized, r.Code, label)
			if pending && !hasBody && !strings.Contains(o.path, "?") {
				require.Contains(t, []int{501, 422}, r.Code, "%s -> %s", label, r.Body.String())
			}
		}
	}
}

func TestRBACMatrixMatchesWeb(t *testing.T) {
	path := "../../../../web/src/lib/permissions.ts"
	if _, err := os.Stat(path); err != nil {
		t.Skip("apps/web/src/lib/permissions.ts belum ada (dibuat tugas 05-core; 05-core wajib menghapus skip ini)")
	}
	b, err := os.ReadFile(path)
	require.NoError(t, err)
	src := string(b)
	for _, role := range rbac.Roles {
		for _, p := range rbac.Permissions(role) {
			require.Contains(t, src, "'"+p+"'", "permission %s tidak ada di permissions.ts", p)
		}
	}
	// pemeriksaan penuh role->permission dilakukan 05-core terhadap Matrix ini
}
