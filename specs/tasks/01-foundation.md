---
id: 01
executor: sonnet
butuh: []
status: DONE
selesai: 2026-12-18
---
# 01 — FOUNDATION

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** — (tugas pertama) · **Referensi:** `specs/00-OVERVIEW.md`

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Semua path di root repo kecuali `specs/` (hanya boleh mengubah front-matter dan "Laporan akhir" di file tugas ini). `scripts/tasks.sh` dan `CLAUDE.md` sudah ada: perbarui `CLAUDE.md` seperlunya, jangan menulis ulang `tasks.sh`.

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Tujuan
Membuat monorepo yang bisa dijalankan penuh di Docker, dengan pipeline generate yang bekerja ujung ke ujung memakai satu endpoint `health`, serta kerangka (stub) untuk semua modul backend dan semua fitur web, sehingga agent berikutnya hanya mengisi folder miliknya tanpa menyentuh file bersama.

## Yang harus dibuat

### A. Docker
1. `docker-compose.yml` dengan layanan `db`, `api`, `web`, `tools` (profile `tools`), `e2e` (profile `e2e`, harus dapat menjalankan skrip Playwright sekali-jalan, lihat H; suite penuh oleh 14-qa).
   - `db`: `postgres:16-alpine`, volume `pgdata`, healthcheck `pg_isready`, host port `5433`. `docker/db-init/01-create-test-db.sql` membuat DB `takmirin_test` dan ekstensi `citext`, `btree_gist`, `pgcrypto` di kedua DB.
   - `api`: build `apps/api/Dockerfile.dev` (base `golang:1.23-bookworm` + `chromium` + `fonts-liberation` + `fonts-noto-core` + `ca-certificates` + `air`). Mount repo ke `/workspace`, volume cache `gomod` & `gobuild`. Port `8080`. `depends_on: db (healthy)`. Perintah `air`. Env dari `.env`.
   - `web`: build `apps/web/Dockerfile.dev` (`node:22-bookworm-slim` + corepack/pnpm). Mount repo, volume `node_modules` bernama. Port `5173`. Perintah `pnpm --filter web dev --host 0.0.0.0`.
   - `tools`: `docker/Dockerfile.tools` = Go 1.23 + Node 22 + pnpm + `oapi-codegen` v2 + `sqlc` + `migrate` (tag `postgres`) + `@redocly/cli` + `yq` + `jq` + `sharp-cli` + `poppler-utils` (pdftoppm/pdftotext), versi dipin. Mount repo ke `/workspace`. Terhubung ke jaringan compose agar bisa menjangkau `db`.
2. `docker-compose.prod.yml` + `apps/api/Dockerfile` (multi-stage, distroless tidak boleh karena butuh Chromium → `debian:bookworm-slim` + chromium) + `apps/web/Dockerfile` (build Vite lalu nginx dengan `docker/nginx.conf`: SPA fallback, proxy `/api` ke `api:8080`, header cache aset `immutable`, `sw.js` & `manifest.webmanifest` `no-cache`).
3. `.env.example` (dan salin ke `.env` oleh `make dev` bila belum ada) berisi: `APP_ENV=dev DATABASE_URL TEST_DATABASE_URL JWT_SECRET COOKIE_SECURE=false STORAGE_DIR=/data/storage CHROME_BIN=/usr/bin/chromium PUBLIC_BASE_URL=http://localhost:5173 DEFAULT_ORG_SLUG=al-hikmah VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_SUBJECT TZ=Asia/Jakarta`. `.dockerignore`, `.gitignore`, `.editorconfig`.

### B. Makefile
Implementasikan target pada `00-OVERVIEW.md` §8. Semua perintah dijalankan lewat `docker compose` (`run --rm tools ...` untuk generate/migrate/lint/spec). Perilaku:
- `make dev`: salin `.env` jika belum ada → `up -d db` → `migrate` → `up api web` (foreground, log gabungan). Setelah itu `http://localhost:5173` dan `http://localhost:8080/api/v1/health` hidup.
- `make up` / `down` / `logs` / `psql`.
- `make generate`: urutan `scripts/gen-spec-copy.sh` (salin `packages/openapi/openapi.yaml` → `apps/api/internal/spec/openapi.yaml`), `scripts/gen-oapi.sh` (oapi-codegen per tag), `sqlc generate`, Orval (`pnpm --filter web generate`), lalu `gofmt` & prettier pada hasilnya.
- `make generate-check`: jalankan `generate` lalu `git diff --exit-code` pada path hasil generate (repo harus sudah di-`git init` dan commit awal oleh agent ini).
- `make migrate` / `migrate-down` / `migrate-new name=x` (membuat pasangan `.up.sql/.down.sql` bernomor berurut) — menargetkan DB dev; `make test-api` menjalankan migrasi pada DB test terlebih dulu.
- `make seed` → `go run ./cmd/seed` di container api; `make reset-db` → drop & buat ulang schema, `migrate`, `seed`.
- `make test-api` = `go test ./... -race -count=1` di container api (DB test). `make test-web` = `pnpm --filter web test --run`. `make test` = keduanya.
- `make lint` = `go vet` + `golangci-lint` (dipasang di image tools, config `.golangci.yml`) + `eslint` + `tsc --noEmit`.
- `make check` = `scripts/check-rules.sh` (lihat F) + `lint`. `make spec-lint` = `redocly lint`. `make spec-check` = `scripts/check-spec.sh` (dibuat sebagai stub lulus pada 01; diisi penuh oleh 02).
- `make build` = build image prod. `make verify` seperti `00-OVERVIEW.md` §8. `make e2e` = stub yang mencetak "diisi oleh tugas 14-qa" dan exit 0.

### C. Backend skeleton (`apps/api`)
- `go.mod` (module `github.com/takmirin/api`), dependensi yang disetujui: `chi/v5`, `oapi-codegen/runtime`, `getkin/kin-openapi`, `jackc/pgx/v5`, `golang-jwt/jwt/v5`, `golang.org/x/crypto`, `chromedp/chromedp`, `pdfcpu/pdfcpu`, `skip2/go-qrcode`, `microcosm-cc/bluemonday`, `SherClockHolmes/webpush-go`, `disintegration/imaging`, `google/uuid`, `stretchr/testify`, `rs/zerolog`. Catat versi di `docs/VERSIONS.md`.
- `cmd/server/main.go`: muat config (`internal/config`, dari env, gagal cepat jika `JWT_SECRET` kosong di non-dev), buka pgxpool, bangun `app.Deps`, router chi (middleware: request-id, real-ip, logger zerolog, recover → problem+json, timeout 30s, gzip), mount modul via `internal/modules/registry.go`, graceful shutdown.
- `internal/app/deps.go`: `type Deps struct { Cfg config.Config; Pool *pgxpool.Pool; Q *db.Queries; Log zerolog.Logger; Spec *openapi3.T }` (agent 04 akan menambah field lain: Auth, Storage, PDF, Audit, dst. — tambahkan komentar `// 04 menambah di sini`).
- `internal/modules/registry.go`: slice `[]Module` berisi semua 18 tag modul; interface `type Module interface { Name() string; Register(r chi.Router, d *app.Deps) }`. Buat paket stub untuk **setiap** tag (`module.go` dengan `Register` kosong) kecuali `health` yang diimplementasikan penuh.
- `internal/modules/health`: `GET /api/v1/health` → `{"data":{"status":"ok","db":"ok","version":"<git sha atau dev>"}}`, ping DB; handler memakai paket hasil generate `health/api`.
- `internal/platform/httpx`: `OK`, `List`, `Fail`, `AppError`, tipe `Problem`, pembaca `page/limit`; test-nya. (Agent 04 memakai dan boleh memperluas.)
- `internal/spec`: embed `openapi.yaml` hasil salin.
- `.air.toml` di `apps/api`.
- `cmd/seed/main.go`: stub yang mencetak "seed diisi oleh tugas 04" dan exit 0 (agar `make seed` tidak error sebelum 04).

### D. Pipeline OpenAPI minimal
- `packages/openapi/openapi.yaml`: OpenAPI 3.0.3 dengan `servers: [{url: /api/v1}]`, security scheme `cookieAuth` (apiKey in cookie `access_token`), komponen `Problem`, `Meta`, tag `health`, dan operasi `GET /health` (`operationId: getHealth`, `x-permission: public`, `security: []`). Ini akan **diganti penuh oleh 02**; struktur komponen dasar harus dipertahankan.
- `scripts/gen-oapi.sh`: ambil daftar tag dengan `yq`, untuk tiap tag tulis config sementara (`package: api`, `generate: {chi-server: true, models: true}`, `output-options: {include-tags: [<tag>]}` — biarkan prune default aktif), keluaran ke `apps/api/internal/modules/<tag>/api/api.gen.go`. Tag yang tidak punya operasi dilewati. Script idempoten dan menghapus keluaran tag yang sudah tidak ada.
- Middleware validasi: `internal/platform/httpx/oapi_validator.go` membungkus `oapi-codegen/nethttp-middleware` (kin-openapi `OapiRequestValidator`) dengan spec ter-embed; `AuthenticationFunc` = no-op (auth ditangani middleware 04); error validasi dipetakan ke problem `VALIDATION_ERROR`. Pasang global di router.

### E. Web skeleton (`apps/web`)
- pnpm workspace di root (`pnpm-workspace.yaml`: `apps/*`). Vite + React 19 + TypeScript strict, alias `@` → `src`. Tailwind v4 via `@tailwindcss/vite`. Versi dipin di lockfile; catat di `docs/VERSIONS.md`.
- `vite.config.ts`: proxy `/api` → `http://api:8080` (env `VITE_API_PROXY`), `server.host`, `watch.usePolling` true (untuk bind mount Docker). Placeholder `VitePWA` ditambahkan oleh 05.
- `orval.config.ts`: input `../../packages/openapi/openapi.yaml`, output `src/lib/api-generated`, `mode: 'tags-split'`, `client: 'react-query'`, `schemas: 'src/lib/api-generated/model'`, `override.mutator: { path: 'src/lib/api-mutator.ts', name: 'apiMutator' }`, `clean: true`.
- `src/lib/api-mutator.ts` (SATU-SATUNYA tempat `fetch` boleh dipakai): `credentials: 'include'`; menambah header `X-CSRF-Token` dari cookie `csrf_token` pada method tidak aman (jika cookie belum ada, panggil `GET /api/v1/auth/csrf` sekali dulu); parse problem+json menjadi `class ApiError { status, code, detail, errors, requestId }`; pada 401 untuk path selain `/auth/*`, panggil `POST /auth/refresh` satu kali (single-flight lewat promise modul) lalu ulangi permintaan; jika gagal lempar `ApiError` 401; menangani respons non-JSON (PDF/CSV/blob) dengan mengembalikan `Blob` bila `Content-Type` bukan JSON; mendukung `FormData` tanpa set `Content-Type`.
- Router: `src/main.tsx` hanya memasang `QueryClientProvider`, `RouterProvider`, `Toaster` (sonner). `src/routes/index.tsx` membangun `createBrowserRouter` dari `src/routes/<fitur>/routes.tsx` (setiap fitur mengekspor `export const routes: RouteObject[]` dengan `lazy`; opsional juga `export const publicRoutes: RouteObject[]` untuk halaman publik di bawah `/p/:orgSlug`). Fitur `publik` mengekspor `buildPublicRoutes(extra: RouteObject[]): RouteObject[]` (stub: satu rute `/p/:orgSlug` dengan children = `extra`); `routes/index.tsx` mengumpulkan semua `publicRoutes` fitur lain dan memanggil `buildPublicRoutes(...)`. Buat stub untuk **semua 14 fitur** pada `00-OVERVIEW.md` §4 (halaman placeholder "Segera hadir"), dengan path sesuai peta route. Halaman `home` memanggil `useHealth()` (`src/hooks/useHealth.ts` membungkus hook Orval `useGetHealth`) dan menampilkan status — bukti pipeline hidup.
- ESLint (flat config) dengan `no-restricted-imports` (zustand, redux, @reduxjs/toolkit, jotai, recoil, mobx, axios, `@/lib/api-generated*` kecuali untuk berkas `src/hooks/**` dan `src/lib/**`) dan `no-restricted-syntax` untuk `createContext`. Vitest + Testing Library + jsdom, `src/test/setup.ts`.
- Prettier config.

### F. Aturan otomatis — `scripts/check-rules.sh`
Gagal (exit 1) dengan pesan jelas jika:
1. ada `fetch(` / `XMLHttpRequest` / `axios` di `apps/web/src` selain `src/lib/api-mutator.ts` dan file test;
2. ada impor library state terlarang atau `createContext` di `apps/web/src` (kecuali daftar putih kosong);
3. ada impor `@/lib/api-generated` di luar `src/hooks/**`, `src/lib/**`;
4. ada route chi di Go yang di-mount di luar paket `api` hasil generate (cari `r.Get(`, `r.Post(`, `.Handle(` di `internal/modules/**` selain `api.gen.go` dan `module.go` yang hanya boleh memanggil `api.HandlerWithOptions`); `health` termasuk;
5. ada statement di `packages/db/queries/*.sql` (`FROM`/`JOIN`/`UPDATE`/`DELETE FROM`/`INSERT INTO` pada tabel selain `organizations`) yang tidak memuat `org_id` dalam statement yang sama, kecuali statement diberi komentar `-- rules:allow-no-org <alasan>` tepat di atasnya;
6. ada `CREATE TABLE` di `packages/db/migrations/*.up.sql` tanpa kolom `org_id` (kecuali tabel `organizations`) atau tanpa kolom `deleted_at` (kecuali tabel di `scripts/rules-no-deleted-at.txt`, dibuat 01 dengan isi persis: `organization_settings refresh_tokens letter_number_counters audit_logs document_signatures masjid_schedule_changes notifications letter_in_attachments masjid_kajian_materials`).
Skrip diuji dengan satu kasus gagal sengaja lalu dihapus.

### G. Dokumen agent
- `/CLAUDE.md` sudah ada (dibuat bersama spek): perbarui seperlunya (perintah `make` nyata, struktur final), tetap ≤ 80 baris.
- `docs/VERSIONS.md`: daftar versi dipin + alasan jika menyimpang dari spek.
- `git init`, commit awal setelah semua lulus.

### H. Antrean tugas & bidikan layar (tambahan untuk model tugas per-file)
- `scripts/tasks.sh` (sudah ada, jangan ditulis ulang) dipanggil target `make tasks` (`list`), `make tasks-next` (`next`), dan `make tasks-check` (`check`); `make check` ikut menjalankan `tasks-check`. Status tiap tugas hidup di front-matter `specs/tasks/*.md` (tidak ada berkas progres bersama).
- Layanan `e2e` **harus sudah dapat menjalankan skrip Playwright sekali-jalan** (bukan stub): image `mcr.microsoft.com/playwright`, terhubung ke jaringan compose. Tambahkan `scripts/shot.mjs` + target `make shot ID=<id-tugas> PATHS=/a,/b [ROLE=admin] [VIEWPORTS=360x640,1280x800] [THEMES=light,dark]`: login lewat UI dengan akun seed (`ROLE@alhikmah.test`, sandi `Password123!`; lewati login untuk path publik `/p/...`, `/verifikasi/...`, `/login`), membuka tiap path pada tiap viewport & tema (`colorScheme`), menyimpan PNG ke `design/screens/<ID>/<slug>-<WxH>-<tema>.png`, mencetak `OVERFLOW <path> <viewport> <scrollWidth>><innerWidth>` dan exit 1 bila `scrollWidth > innerWidth`. Skrip dipakai tugas `-ui` untuk bukti visual.

## Kriteria penerimaan
1. `make dev` dari clone bersih (tanpa `.env`) → `curl -s localhost:8080/api/v1/health` mengembalikan JSON sesuai bentuk di atas; `curl -sI localhost:5173/` 200; halaman home menampilkan "ok" dari hook (verifikasi dengan `curl localhost:5173/api/v1/health` melalui proxy).
2. `make generate && make generate-check` → exit 0, diff nol; ubah satu baris `openapi.yaml` (mis. deskripsi operasi) → `generate-check` gagal sebelum generate ulang dan commit.
3. `make check`, `make spec-lint`, `make test` hijau. `make test-api` mencakup test `httpx` dan test health (integrasi DB test).
4. `scripts/check-rules.sh` terbukti menolak pelanggaran #1, #2, #3 (uji manual lalu dibatalkan).
5. `docker compose --profile tools run --rm tools sh -c 'oapi-codegen --version && sqlc version && migrate -version && yq --version'` sukses.
6. `make build` membangun kedua image prod tanpa error.
7. Folder stub: 18 paket modul backend + 14 folder fitur web ada, dan `go build ./...` + `pnpm --filter web build` sukses.
8. `make tasks`, `make tasks-next`, `make tasks-check` berjalan dan menampilkan 21 tugas; `make shot ID=01 PATHS=/login VIEWPORTS=360x640 THEMES=light,dark` menghasilkan 2 PNG di `design/screens/01/` dan exit 0.
9. `git init` + commit awal dibuat setelah semua kriteria lulus.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
  1. `make dev` → db+migrate+api+web hidup; `curl localhost:18080/api/v1/health` → `{"data":{"db":"ok","status":"ok","version":"dev"}}`; `curl -sI localhost:15173/` → 200; `curl localhost:15173/api/v1/health` (proxy Vite) → JSON sama. Port host diganti di `.env` lokal (5433/8080/5173 dipakai proses lain di mesin ini); `.env` otomatis disalin dari `.env.example` oleh target `.env`. Halaman home memakai `useHealth()` (tidak diverifikasi lewat browser; hanya lewat proxy).
  2. `make generate-check` → "ok (diff nol)"; setelah mengubah satu baris `openapi.yaml` → "GAGAL" exit 1 (lalu di-revert dan kembali ok).
  3. `make check` (check-rules ok, tasks-check ok 23 tugas, go vet+golangci-lint+eslint+tsc bersih), `make spec-lint` (valid), `make test` (api: config, health integrasi DB test, httpx ok; web: 7 tes lulus) → hijau.
  4. Uji manual check-rules.sh: pelanggaran #1 (fetch), #2 (zustand, createContext), #3 (impor api-generated), serta #4, #5, #6 ditolak dengan pesan jelas; berkas uji dihapus, check kembali ok.
  5. `tools sh -c 'oapi-codegen --version && sqlc version && migrate -version && yq --version'` → v2.4.1, v1.27.0, `dev`, yq v4.44.6 (exit 0).
  6. `make build` → image takmirin-api:latest dan takmirin-web:latest terbangun.
  7. 18 paket modul backend + 14 folder fitur web (+`publik`) ada; `go vet ./...` dan `pnpm --filter web build` sukses.
  8. `make tasks` menampilkan 23 tugas (spek menyebut 21; jumlah file nyata 23), `tasks-next`, `tasks-check` jalan; `make shot ID=01 PATHS=/login VIEWPORTS=360x640 THEMES=light,dark` → 2 PNG di `design/screens/01/`, exit 0.
  9. `git init -b main` + commit "tugas 01: foundation".
- Deviasi / keputusan konservatif yang diambil: lihat bagian "Penyimpangan" di `docs/VERSIONS.md` (tailwind 4.0.17, vitest 3.0.4, vite 6.0.11, `pnpm test` = `vitest run`, port host via env, nama project compose `takmirin-dev`/`takmirin-prod`, `-race` dilewati otomatis bila TSan tidak didukung kernel arm64 ini). Tambahan: `scripts/migrate.sh` (migrate dilewati bila belum ada berkas migrasi, karena golang-migrate gagal pada folder kosong), `packages/db/queries/health.sql` (query `Ping` agar sqlc dapat generate; tugas 03 boleh menghapus), `redocly.yaml`, `apps/api/tools.go` penjaga dependensi, validator OpenAPI mencetak WARN startup soal `Servers` (tidak berbahaya; server relatif `/api/v1`), `migrate -version` mencetak `dev`. Direktori `node_modules` di root dan `apps/web` dimiliki root (titik mount volume Docker; di-.gitignore).
- Perubahan di luar Kepemilikan (file, alasan): tidak ada.
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada. Halaman home belum diverifikasi di browser (login/seed belum ada).
