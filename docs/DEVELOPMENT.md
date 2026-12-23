# Pengembangan Takmirin

Untuk pengembang dan pengelola rilis. Memakai aplikasi: lihat [`README.md`](../README.md).

## Prasyarat
Hanya **Docker** (dengan plugin `compose`) dan **make**. Semua perintah (build, tes, generate, e2e) berjalan di dalam kontainer; jangan memasang Go/Node di host.

## Mulai cepat (pengembangan)
```bash
cp .env.example .env        # dibuat otomatis oleh make bila belum ada; ubah *_HOST_PORT bila port bentrok
make dev                    # db + migrasi + api (:8080) + web (:5173), hot reload
make seed                   # (terminal lain) data demo lengkap Masjid Al-Hikmah (idempoten)
```
Buka `http://localhost:5173` (atau `WEB_HOST_PORT` di `.env`). `make reset-db` mengosongkan DB, memigrasi ulang, me-restart api, lalu seed.

### Akun demo (hanya dev/QA)
Sandi semua akun: `Password123!`

| Role | Email |
|---|---|
| super_admin | `admin@alhikmah.test` |
| ketua | `ketua@alhikmah.test` |
| sekretaris | `sekretaris@alhikmah.test` |
| bendahara | `bendahara@alhikmah.test` |
| anggota | `anggota@alhikmah.test` |

Halaman publik: `/p/al-hikmah` (jadwal, kajian, struktur, laporan kas `/p/al-hikmah/laporan-kas`), verifikasi dokumen `/verifikasi/<kode>`. `make seed` mencetak kode verifikasi dokumen contoh. Seed menolak jalan bila `APP_ENV` bukan `dev` (kecuali `SEED_ALLOW_NON_DEV=1`).

## Perintah `make`
| Perintah | Fungsi |
|---|---|
| `make dev` / `up` / `down` / `logs` | siklus hidup stack dev |
| `make seed` / `reset-db` | data demo / reset DB + migrasi + restart api + seed |
| `make migrate` / `migrate-down` / `migrate-new name=x` | migrasi (golang-migrate) |
| `make generate` / `generate-check` | oapi-codegen, sqlc, Orval; `-check` gagal bila hasil commit berbeda |
| `make test` (`test-api`, `test-web`) | tes Go (Postgres asli `takmirin_test`) dan Vitest + MSW |
| `make check` | aturan keras (`scripts/check-rules.sh`) + `tasks-check` + lint |
| `make lint` / `spec-lint` / `spec-check` | go vet + golangci-lint + eslint + tsc / redocly / konsistensi spek |
| `make e2e` | suite Playwright penuh (mereset DB dev); `E2E_ARGS="--project=desktop tests/pwa.spec.ts"` untuk sebagian |
| `make verify` | `check` + `spec-check` + `generate-check` + `test` + `e2e` |
| `make image` / `image-smoke` / `build` | membangun image tunggal `takmirin:local` / + uji asap dengan Postgres / alias `image` |
| `make psql` / `shot ID=<id> PATHS=/a,/b` | shell DB / tangkapan layar bukti visual |
| `make tasks` / `tasks-next` / `tasks-check` | antrean tugas agent (`specs/tasks/`) |

## Struktur repo
```
apps/api            Go (cmd/server, cmd/seed, internal/modules/<tag>, internal/platform/*)
apps/web            React + Vite PWA (src/routes/<fitur>, src/hooks, src/lib/api-generated)
packages/openapi    openapi.yaml - satu-satunya kontrak API (160 operasi)
packages/db         migrations/, queries/ (sqlc), sqlc.yaml
e2e                 Playwright (tests/, support/, fixtures/)
Dockerfile          image tunggal (API + web + Chromium); docker-compose.prod.yml = app + Postgres
docker/             Dockerfile.tools, db-init (dev)
.github/workflows   ci.yml (check + uji asap image), release.yml (tag vX.Y.Z -> GHCR + GitHub Release)
docs/               ARCHITECTURE.md, OPERATIONS.md, VERSIONS.md, samples/ (PDF contoh)
scripts/            check-rules.sh, gen-*.sh, tasks.sh, shot.mjs
specs/              00-OVERVIEW.md (keputusan final) + tasks/ (satu berkas per tugas agent)
design/             brief visual + tangkapan layar bukti
```

## Rilis (maintainer)
```bash
git tag v1.2.3 && git push origin v1.2.3
```
Workflow `.github/workflows/release.yml` membangun image multi-arch, mendorongnya ke GHCR (`1.2.3`, `1.2`, `1`, `latest`; pra-rilis `v1.2.3-rc.1` hanya `1.2.3-rc.1`), lalu membuat GitHub Release dengan catatan otomatis. Hanya memakai `GITHUB_TOKEN`. Setelah rilis pertama: **GitHub > Packages > takmirin > Package settings > Change visibility > Public** (sekali; tidak bisa dari workflow) agar image dapat ditarik tanpa login; label `org.opencontainers.image.source` sudah menautkan paket ke repo. Build lokal: `make image` / `make image-smoke`.

## Dokumen teknis
- [`ARCHITECTURE.md`](ARCHITECTURE.md): alur request, penomoran & TTD, modul masjid & worker, keputusan final, deviasi.
- [`VERSIONS.md`](VERSIONS.md): versi dipin dan alasannya.
- [`samples/`](samples/): contoh kwitansi donasi dan laporan kas bulanan (PDF hasil render).
- [`specs/00-OVERVIEW.md`](../specs/00-OVERVIEW.md): keputusan final, konvensi API, RBAC.

## Status proyek
Semua tugas `01`-`14` selesai (`make tasks`). Ringkasan: 160 operasi OpenAPI berimplementasi penuh (tanpa stub), 19 modul backend (satu per tag OpenAPI), 14 fitur web, PWA dengan prompt pembaruan, seed lengkap, suite e2e Playwright (mobile + desktop). Risiko dan batasan yang diketahui ada di `docs/OPERATIONS.md` bagian "Batasan yang diketahui"; ringkasan akhir proyek di `specs/tasks/14-qa-e2e-docs.md` bagian "Laporan akhir".
