# Organisasi dari Subdomain (bagian 1/3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bila `BASE_DOMAIN` diisi, tiap organisasi dilayani di `<slug>.<BASE_DOMAIN>`; bila kosong, perilaku tidak berubah.

**Architecture:** Paket `platform/tenant` membaca header `Host` dan menaruh organisasi di context lewat satu middleware sebelum `rbac.Authorize`. Login, situs bawaan, dan tautan verifikasi mengambil slug dari context, bukan langsung dari `DEFAULT_ORG_SLUG`.

**Tech Stack:** Go 1.23 (Chi, sqlc, pgx), React + React Router, Vitest/msw.

**Spec:** `docs/superpowers/specs/2026-12-23-multi-domain-design.md` (Tahap 1 dan subperintah pengelola).

## Global Constraints

- Ikuti `CLAUDE.md`: semua perintah lewat Docker/`make`; kontrak hanya di `packages/openapi/openapi.yaml`; hasil generate tidak diedit tangan; UI Indonesia, mobile 360px.
- `BASE_DOMAIN` kosong = perilaku sama persis; tes yang sudah ada lulus **tanpa diubah**.
- `X-Forwarded-Host` tidak dipercaya.
- Host tak dikenal tidak pernah jatuh ke `DEFAULT_ORG_SLUG`.
- Kode error baru: `ORG_NOT_FOUND`, HTTP 404, pesan "Organisasi tidak ditemukan".
- Repo publik: tanpa rahasia atau detail server.
- Cabang kerja dibuat dari `origin/main` (jangan dari `docs/handoff`, yang memuat commit yang tidak boleh di-push); bawa berkas spec dan rencana dengan cherry-pick.
- `make generate-check` gagal di dalam git worktree (lihat catatan handoff); jalankan di clone biasa atau andalkan CI.
- Git belum punya identitas: commit memakai `git -c user.name=... -c user.email=...` mengikuti commit sebelumnya.

Menjalankan satu tes Go (setelah `make test-api` pernah jalan):
`docker compose run --rm api go test ./internal/<paket>/ -run <Nama> -count=1`

## Review Focus

- Host dengan huruf besar, port, atau titik di akhir (`Org-A.Induk.Test:443.`) harus tetap dikenali (Task 1).
- Cookie sesi/refresh organisasi A yang dikirim ke host B harus ditolak, termasuk `/auth/refresh` (Task 2).
- Healthcheck lewat `127.0.0.1` harus tetap 200 di mode multi (Task 2).
- Organisasi yang dinonaktifkan: sesi lama ditolak (Task 2) dan worker tidak lagi mengirim pengingat atau membuat donasi rutin untuknya (Task 5).
- Domain induk tanpa label (`induk.test`) dan label bertingkat (`a.b.induk.test`) bukan organisasi (Task 1).

---

### Task 1: Konfigurasi dan pembacaan host

**Files:**
- Modify: `apps/api/internal/config/config.go`
- Create: `apps/api/internal/platform/tenant/host.go`
- Test: `apps/api/internal/platform/tenant/host_test.go`

**Interfaces:**
- Produces: `config.Config.BaseDomain string` (env `BASE_DOMAIN`, dinormalkan huruf kecil tanpa titik depan/belakang); `tenant.Label(host, base string) (label string, ok bool)`; `tenant.PublicURL(cfg config.Config, slug string) string`.

- [ ] **Step 1: Tulis tes gagal**

```go
func TestLabel(t *testing.T) {
	for _, c := range []struct {
		host, want string
		ok         bool
	}{
		{"org-a.induk.test", "org-a", true},
		{"Org-A.Induk.Test:443", "org-a", true},
		{"org-a.induk.test.", "org-a", true},
		{"induk.test", "", false},
		{"a.b.induk.test", "", false},
		{"org-a.lain.test", "", false},
		{"org-ainduk.test", "", false},
		{"127.0.0.1:8080", "", false},
		{"", "", false},
	} {
		got, ok := Label(c.host, "induk.test")
		require.Equal(t, c.ok, ok, c.host)
		require.Equal(t, c.want, got, c.host)
	}
}

func TestPublicURL(t *testing.T) {
	single := config.Config{PublicBaseURL: "https://app.test/"}
	require.Equal(t, "https://app.test", PublicURL(single, "org-a"))
	multi := config.Config{PublicBaseURL: "http://localhost:5173", BaseDomain: "induk.test"}
	require.Equal(t, "http://org-a.induk.test:5173", PublicURL(multi, "org-a"))
}
```

- [ ] **Step 2:** Jalankan `./internal/platform/tenant/`; harapkan gagal kompilasi.
- [ ] **Step 3:** Implementasikan kedua fungsi dan field config. `PublicURL` mode multi: skema dan port dari `PublicBaseURL`, host `slug.BaseDomain`.
- [ ] **Step 4:** Tes lulus.
- [ ] **Step 5:** Commit `feat(api): setelan BASE_DOMAIN dan pembacaan host`.

### Task 2: Middleware organisasi dan login per host

**Files:**
- Create: `apps/api/internal/platform/tenant/middleware.go`
- Modify: `apps/api/internal/platform/auth/context.go`, `apps/api/internal/platform/rbac/authorize.go`, `apps/api/internal/platform/httpx/problem.go`, `apps/api/internal/app/server/router.go`, `apps/api/internal/modules/auth/service.go`, `apps/api/internal/modules/site/service.go`, `apps/api/internal/platform/testutil/{env,client}.go`
- Test: `apps/api/internal/platform/tenant/middleware_test.go` (paket `tenant_test`)

**Interfaces:**
- Consumes: `tenant.Label`, `config.Config.BaseDomain`, query `GetOrganizationBySlug`.
- Produces:
  - `type tenant.Org struct{ ID uuid.UUID; Slug string }`
  - `tenant.FromContext(ctx) (Org, bool)`
  - `tenant.Slug(ctx context.Context, cfg config.Config) (string, error)`: mode satu domain → `cfg.DefaultOrgSlug`; multi → slug dari context atau `httpx.OrgNotFound()`
  - `tenant.Middleware(cfg config.Config, rs *rbac.Resolver, q *db.Queries) func(http.Handler) http.Handler`
  - `httpx.CodeOrgNotFound`, `httpx.OrgNotFound() *AppError`
  - `auth.WithoutClaims(ctx) context.Context`
  - `rbac.OpInfo.PathOrgSlug string` (parameter path `orgSlug`, diisi di `Find`)
  - Tes: `testutil.WithBaseDomain(string) Option`, field `testutil.Client.Host string`

- [ ] **Step 1: Tulis tes gagal.** `NewTestEnv(t, testutil.WithBaseDomain("induk.test"))`; org default `al-hikmah`, buat `org-b`, satu user di masing-masing.

```go
// TestLoginPerHost
//  Host "al-hikmah.induk.test", user A -> 200, me.org.slug == "al-hikmah"
//  Host "org-b.induk.test",    user B -> 200, me.org.slug == "org-b"
//  Host "org-b.induk.test",    user A -> 401 UNAUTHENTICATED
//  Host "tidakada.induk.test" dan "induk.test", login -> 404 ORG_NOT_FOUND
// TestSessionBoundToHost
//  klien login di A, Host diganti ke B: GET /auth/me -> 401; POST /auth/refresh -> 401
//  kembali ke A: GET /auth/me -> 200
// TestPublicBoundToHost
//  Host A: GET /public/default-site -> org_slug "al-hikmah"; GET /public/org-b/site -> 404
//  Host B: GET /public/default-site -> org_slug "org-b"
//  Host tak dikenal: GET /public/default-site -> 404 ORG_NOT_FOUND
// TestHealthAnyHost
//  Host "127.0.0.1:8080": GET /health -> 200
// TestForwardedHostIgnored
//  Host B + header X-Forwarded-Host "al-hikmah.induk.test": default-site -> "org-b"
// TestDisabledOrg
//  setelah UPDATE organizations SET deleted_at = now() WHERE slug='org-b':
//  klien B yang sudah login: GET /auth/me -> 404 ORG_NOT_FOUND
```

- [ ] **Step 2:** Jalankan; gagal.
- [ ] **Step 3:** Implementasikan.
  - Middleware dipasang setelah `d.Auth.Authenticate`, sebelum `rbac.Authorize`; tidak berbuat apa-apa bila `BaseDomain` kosong.
  - Operasi non-publik tanpa organisasi → `ORG_NOT_FOUND`.
  - Claims dengan `OrgID` berbeda → dibuang (`WithoutClaims`), sehingga rbac membalas 401.
  - `PathOrgSlug` tidak kosong dan berbeda dari slug host → 404 `NOT_FOUND`.
  - `auth.Service.Login` memakai `tenant.Slug`; kunci limiter menjadi `ip|slug|email`. `Refresh` menolak (401, tanpa merotasi) token yang `OrgID`-nya bukan organisasi context.
  - `site.Service.DefaultSite` memakai `tenant.Slug`.
  - `testutil.Client.Host` mengisi `req.Host`.
- [ ] **Step 4:** Tes baru lulus, lalu `make test-api` seluruhnya lulus tanpa mengubah tes lama.
- [ ] **Step 5:** Commit `feat(api): organisasi ditentukan dari subdomain`.

### Task 3: Tautan verifikasi per organisasi

**Files:**
- Modify: `packages/db/queries/documents.sql` (`GetOrgForSheet` ikut mengembalikan `o.slug`), hasil `make generate`, `apps/api/internal/modules/documents/service.go` (`finalize`)
- Test: `apps/api/internal/modules/documents/verify_url_test.go`

**Interfaces:**
- Consumes: `tenant.PublicURL(cfg, slug)`.
- Produces: `func verifyURL(cfg config.Config, slug, code string) string` di paket `documents`.

- [ ] **Step 1: Tes gagal**

```go
require.Equal(t, "https://app.test/verifikasi/ABC", verifyURL(config.Config{PublicBaseURL: "https://app.test"}, "org-a", "ABC"))
require.Equal(t, "https://org-a.induk.test/verifikasi/ABC",
	verifyURL(config.Config{PublicBaseURL: "https://x.test", BaseDomain: "induk.test"}, "org-a", "ABC"))
```

- [ ] **Step 2:** Gagal kompilasi.
- [ ] **Step 3:** Tambah kolom ke query, `make generate`, pakai `verifyURL` di `finalize`.
- [ ] **Step 4:** `make test-api` lulus.
- [ ] **Step 5:** Commit `feat(api): tautan verifikasi memakai alamat organisasi`.

### Task 4: Halaman "Organisasi tidak ditemukan"

**Files:**
- Create: `apps/web/src/routes/more/OrgNotFoundPage.tsx`, `apps/web/src/routes/more/org-not-found.test.tsx`
- Modify: `apps/web/src/lib/guards.ts`, `apps/web/src/routes/index.tsx`

**Interfaces:**
- Consumes: `ApiError.code === 'ORG_NOT_FOUND'` dari `GET /public/default-site`.
- Produces: `requireKnownOrg(): Promise<null>` di `guards.ts`; rute akar tanpa path yang memakainya, membungkus semua rute lain; `ErrorBoundary`-nya merender `OrgNotFoundPage`.

- [ ] **Step 1: Tes gagal** (msw + `createMemoryRouter(appRoutes)`):
  - default-site 404 `ORG_NOT_FOUND` → `/login` dan `/` menampilkan judul "Organisasi tidak ditemukan".
  - default-site 404 `NOT_FOUND` (situs publik mati) → `/login` menampilkan form "Masuk".
  - default-site gagal jaringan (offline) → `/login` tetap tampil.
- [ ] **Step 2:** `make test-web`; gagal.
- [ ] **Step 3:** `requireKnownOrg` hanya melempar pada `ORG_NOT_FOUND`; hasil query memakai `staleTime` yang sama dengan `fetchDefaultSlug`. Halaman: judul di atas dan kalimat "Periksa kembali alamat yang Anda buka.", memakai komponen UI yang sama dengan `NotFoundPage`.
- [ ] **Step 4:** `make test-web` lulus. `make shot ID=multi-domain PATHS=/login` untuk bukti tampilan normal.
- [ ] **Step 5:** Commit `feat(web): halaman organisasi tidak ditemukan`.

### Task 5: Subperintah pengelola

**Files:**
- Create: `apps/api/internal/platform/orgadmin/orgadmin.go`, `orgadmin_test.go`
- Modify: `apps/api/cmd/server/main.go`, `packages/db/queries/organization.sql`, query worker bila tes menunjukkan perlu (`packages/db/queries/{schedule,donors}.sql`)

**Interfaces:**
- Produces: `orgadmin.List(ctx, q) ([]db.Organization, error)` (hanya yang aktif); `orgadmin.Disable(ctx, pool, slug string) error` (set `deleted_at`, `audit.Record` di transaksi yang sama); CLI `server org list` dan `server org disable <slug>`.

- [ ] **Step 1: Tes gagal**
  - `Disable` pada `org-b`: hilang dari `List`, baris audit ada, `al-hikmah` utuh.
  - `Disable` pada slug tak dikenal mengembalikan error berisi slug itu.
  - Setelah `Disable`, menjalankan `schedule.H1Job` dan `donors.PlansJob` tidak membuat notifikasi atau donasi untuk `org-b`.
- [ ] **Step 2:** Gagal.
- [ ] **Step 3:** Implementasikan; query yang belum memfilter `organizations.deleted_at` diberi join filter itu, lalu `make generate`.
- [ ] **Step 4:** `make test-api` dan `make check` lulus.
- [ ] **Step 5:** Commit `feat(api): daftar dan nonaktifkan organisasi`.

### Task 6: Dokumentasi dan uji image

**Files:**
- Modify: `.env.example`, `docs/samples/env.prod.example`, `docs/OPERATIONS.md`, `README.md`, `scripts/smoke-image.sh`

- [ ] **Step 1:** Di `smoke-image.sh`, tambahkan putaran mode multi (`BASE_DOMAIN=induk.test`, bootstrap slug `org-a`) yang memeriksa: health tanpa host khusus 200; `-H 'Host: org-a.induk.test'` pada `/api/v1/public/default-site` memuat `"org_slug":"org-a"`; host `lain.induk.test` memuat `ORG_NOT_FOUND`.
- [ ] **Step 2:** `make image-smoke`; semua baris `ok`.
- [ ] **Step 3:** Dokumentasikan `BASE_DOMAIN`, `server org`, DNS dan tunnel wildcard (aturan khusus di atas wildcard), dan syarat slug organisasi lama sama dengan subdomainnya.
- [ ] **Step 4:** `make check` dan `make test` lulus.
- [ ] **Step 5:** Commit `docs: mode banyak domain`.
