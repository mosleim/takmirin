# Akses organisasi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native).

**Goal:** API platform mengatur akses organisasi, dan aplikasi menegakkannya.
**Spec:** docs/superpowers/specs/2026-12-24-akses-organisasi-design.md

## Global Constraints
Aturan CLAUDE.md (kontrak di openapi.yaml, `make generate`, audit dalam transaksi, tanpa melonggarkan check-rules).
Teks UI Indonesia, identifier Inggris, mobile 360px.

## Review Focus
- Sesi lama saat organisasi baru dinonaktifkan; host organisasi lain; mode satu domain.
- Operasi publik yang memuat data organisasi (`/public/files`, `/public/verify`, `/public/default-site`).
- `pay_url` berbahaya; `until` kosong pada `warning`.

### Task 1: Penyimpanan dan API platform
- Modify: `packages/openapi/openapi.yaml`, `packages/db/queries/organization.sql`, `apps/api/internal/modules/platform/{handler,service}.go`, `scripts/check-spec.sh` (164)
- Create: `packages/db/migrations/000015_org_access.{up,down}.sql`
- Test: `apps/api/internal/modules/platform/platform_test.go`: daftar membawa `full`/`null`; PUT menyimpan dan terbaca
  di daftar; 401/404/422 (nilai tak dikenal, `javascript:` pada pay_url); audit satu baris, kiriman sama tidak menambah.

### Task 2: Penegakan
- Create: `apps/api/internal/platform/orgaccess/{middleware.go,middleware_test.go}`
- Modify: `apps/api/internal/app/server/router.go`, `apps/api/internal/platform/httpx/response.go` (kode `ORG_READONLY`, `ORG_BLOCKED`)
- Produces: `orgaccess.Middleware(cfg config.Config, rs *rbac.Resolver, q *db.Queries) func(http.Handler) http.Handler`
- Test: `readonly` menolak tulis, mengizinkan baca/masuk/segarkan/ganti sandi/keluar; `blocked` menolak masuk, sesi
  berjalan, situs publik; organisasi lain tidak terpengaruh (mode subdomain).

### Task 3: `access` di `/auth/me`
- Modify: openapi `Me`, `apps/api/internal/modules/auth/service.go`. Test di paket auth.

### Task 4: Web
- Create: `apps/web/src/components/layout/AccessBanner.tsx` (+ tes); Modify: `AppLayout.tsx`, `useNotifications`/halaman
  notifikasi, `routes/more/RouteErrorPage.tsx`, `docs/OPERATIONS.md`.

**Akhir:** `make test`, `make check`, `make spec-check`, `make spec-lint`, `make generate-check` (klon sementara).
