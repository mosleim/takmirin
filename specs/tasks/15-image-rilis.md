---
id: 15
executor: sonnet
butuh: [14-qa]
status: DONE
selesai: 2026-12-19
---
# 15 — IMAGE TUNGGAL, GHCR, RILIS OTOMATIS, BOOTSTRAP SELF-HOST

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 14-qa (`DONE`) · Bukan bagian dari 23 tugas awal; permintaan lanjutan pengguna.

## Tujuan
Satu image Docker (API Go + aset web + Chromium; tanpa DB, Postgres eksternal lewat `DATABASE_URL`) untuk distribusi open source oleh pihak ketiga, dibangun dan didorong ke `ghcr.io/mosleim/takmirin` oleh GitHub Actions, rilis otomatis pada tag `vX.Y.Z`. Generik dan aman secara default; instalasi baru dapat membuat organisasi + `super_admin` pertama tanpa seed.

## Kepemilikan
`Dockerfile`, `docker-compose.prod.yml`, `.github/workflows/**`, `scripts/smoke-image.sh`, `Makefile` (target `image`, `image-smoke`, `build`), `docs/samples/env.prod.example`, `README.md`, `docs/OPERATIONS.md`, `docs/ARCHITECTURE.md`, `docs/VERSIONS.md`, `.env.example`.
Kode: `apps/api/internal/platform/{webui,migrate,bootstrap}/**`, `apps/api/cmd/server/main.go` (subcommand), `apps/api/internal/config/**` (validasi secret), `apps/api/go.mod|go.sum`, `apps/web/src/routes/auth/LoginPage.tsx` (tautan situs publik dari `VITE_DEFAULT_ORG_SLUG`).
Dihapus: `apps/api/Dockerfile`, `apps/web/Dockerfile`, `docker/nginx.conf`.

## Kriteria penerimaan
1. `make image` membangun satu image; `make image-smoke` lulus (health+versi, migrasi, `/login`, header cache `sw.js`/manifest/offline/`/assets/*`, fallback SPA `/p/<slug>`, `/api/*` tak dikenal = 404 JSON, tanpa listing direktori, non-root, tanpa biner seed, Chromium mencetak PDF, HEALTHCHECK healthy, bootstrap + login).
2. Workflow lolos `actionlint`; action dipin ke SHA; hanya `GITHUB_TOKEN`; izin minimal per job; tanpa `pull_request_target`.
3. Tag metadata benar untuk `v1.2.3`, `v1.2.3-rc.1`, `v2.0.0`, `v0.3.1`.
4. App menolak start di luar dev/test bila `JWT_SECRET` kosong/pendek/placeholder atau `VAPID_*` placeholder.
5. `server bootstrap` idempoten, hanya bila `users` kosong, audit, sandi >= 12 dan tak dicatat; dites.
6. `make check` dan `make test` hijau; dokumentasi self-hosting (README, OPERATIONS) ada.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: DONE
- Tanggal: 2026-12-19
- Bukti:
  - `make image VERSION=0.0.0-smoke` -> image `takmirin:local` (arm64, ~1,2 GB terbuka / 329 MB terkompres; Chromium dominan). `scripts/smoke-image.sh` (via `make image-smoke`): 26 pemeriksaan lulus, "SMOKE: SEMUA LULUS" (health db ok + version=label, migrasi otomatis, /login, sw.js/manifest/offline no-cache, /assets immutable, /p/<slug> fallback SPA, /assets/ tanpa listing, /assets/hilang.js 404, /api tak dikenal 404 problem+json, uid 10001, tanpa biner seed, Chromium cetak PDF, HEALTHCHECK healthy, bootstrap + bootstrap kedua no-op + sandi tak muncul di log + login 200).
  - `docker run rhysd/actionlint:1.7.7` pada `.github/workflows/` -> tanpa temuan.
  - Simulasi docker/metadata-action (kode asli pada SHA terpin, API GitHub dipalsukan): v1.2.3 -> 1.2.3,1.2,1,latest; v1.2.3-rc.1 -> 1.2.3-rc.1 saja; v2.0.0 -> 2.0.0,2.0,2,latest; v0.3.1 -> 0.3.1,0.3,latest (tag `0` dilewati).
  - Start production dengan `JWT_SECRET=GANTI-...` -> fatal "JWT_SECRET minimal 32 karakter dan bukan nilai contoh".
  - `make test-api` hijau (semua paket, termasuk `platform/bootstrap`, `platform/webui`, `config`); `make test-web` 361 lulus; `make check` ok ("ok: 24 tugas valid"); `make verify` penuh hijau (generate-check, spec-check, test, e2e 53 lulus, check-pdfs ok; 14m35s).
- Deviasi/catatan:
  - Migrasi dibaca dari berkas `/app/migrations` (disalin saat build), bukan `go:embed`: sumbernya `packages/db/migrations` di luar modul Go sehingga tidak dapat di-embed tanpa salinan hasil generate.
  - `DEFAULT_ORG_SLUG` bawaan berubah `al-hikmah` -> `organisasi` (generik); dev tetap `al-hikmah` lewat `.env.example`. Menyentuh area tugas 02/04 (config); tautan "Lihat website publik" di LoginPage (tugas 05) kini memakai `VITE_DEFAULT_ORG_SLUG` saat build dan disembunyikan bila kosong (image rilis).
  - Validasi secret (JWT >= 32, tanpa placeholder; VAPID tanpa placeholder) ditambahkan di `config.Load` untuk APP_ENV bukan dev/test.
  - `bootstrap` memakai SQL mentah `count(*) FROM users` (tanpa filter org_id, sengaja global) dan `audit.Record` dalam transaksi yang sama.
  - Image tidak lagi menyertakan biner `seed`; nginx dihapus.
  - Tag `latest` pada semver stabil mana pun (termasuk rilis lama yang di-tag belakangan) mengikuti perilaku metadata-action.
- Tidak dapat dibuktikan lokal: eksekusi nyata workflow di runner GitHub (QEMU arm64, cache gha, login GHCR, `gh release create`), build arm64+amd64 multi-arch (hanya arm64 native diuji), visibilitas/penautan paket GHCR, dan atestasi provenance/SBOM.
- Keputusan manual pengguna sebelum rilis publik: (1) pilih dan tambahkan LICENSE (tidak ada; tanpa lisensi = all rights reserved); (2) ubah paket GHCR menjadi Public setelah rilis pertama; (3) konfirmasi nama paket `ghcr.io/mosleim/takmirin`; (4) proteksi tag `v*` (rulesets) dan branch `main`; (5) tinjau README Self-hosting dan ganti `TAKMIRIN_TAG=1.0.0` contoh sesuai rilis nyata; (6) Settings > Actions: workflow permissions default read-only, izinkan Actions membuat rilis.
