# Takmirin — aturan untuk agent

Aplikasi manajemen organisasi modular (Go + React PWA), dibangun bertahap oleh agent berdasarkan spek di `specs/`.

## Mulai dari sini
1. Baca `specs/00-OVERVIEW.md` (keputusan final, konvensi, RBAC, aturan keras) dan `specs/tasks/README.md` (protokol tugas).
2. Ambil **satu** file tugas (`specs/tasks/<id>-*.md`) — `make tasks-next` (atau `scripts/tasks.sh next sonnet|claude-design`) memberi yang siap. Hanya kerjakan bila semua id di "Butuh"-nya `DONE`. Eksekutor ada di front-matter: `sonnet` = non-visual (backend, hook, tes, infra), `claude-design` = kode UI (TSX nyata).
3. Ubah hanya path di bagian "Kepemilikan" file tugasmu. Selesai = semua "Kriteria penerimaan" lulus + bukti di "Laporan akhir" file itu + `status: DONE` di front-matter. Single-shot: jangan bertanya balik, pilih opsi konservatif dan catat deviasi.

## Aturan keras (ditegakkan `make check`)
- Semua perintah lewat Docker/`make` (host hanya punya `docker` + `make`). Jangan memasang tool di host.
- Kontrak API hanya di `packages/openapi/openapi.yaml`; tidak ada endpoint di luar kontrak; kode hasil generate (oapi-codegen, sqlc, Orval) di-commit dan tidak diedit tangan.
- Frontend: tanpa `fetch`/axios di luar `src/lib/api-mutator.ts`; tanpa Redux/Zustand/Jotai/Context untuk state bisnis; halaman memakai custom hooks di `src/hooks/*` yang membungkus hook Orval.
- Backend: handler → service → repository; setiap query difilter `org_id`; setiap tulis memanggil `audit.Record` dalam transaksi yang sama; otorisasi lewat `x-permission` di spec.
- Mobile-first 360px; tanpa scroll horizontal; aksi utama di sticky bar bawah.

## Perintah
`make dev` (db + migrate + api :8080 + web :5173) · `make generate` / `generate-check` · `make migrate` / `migrate-new name=x` · `make seed` / `reset-db` · `make test` (`test-api`, `test-web`) · `make check` (aturan + tasks-check + lint) · `make spec-lint` · `make build` · `make verify` · `make tasks` / `tasks-next` / `tasks-check` · `make shot ID=<id> PATHS=/a,/b` · `make psql` (daftar lengkap: overview §8). Port host dapat diubah di `.env` (`*_HOST_PORT`).

## Peta repo (final)
`apps/api` (Go; `internal/modules/<tag>`, `internal/platform/httpx`) · `apps/web` (`src/routes/<fitur>`, `src/hooks`, `src/lib/api-mutator.ts`, `src/lib/api-generated`) · `packages/openapi/openapi.yaml` · `packages/db/{migrations,queries,sqlc.yaml}` · `scripts/` (`check-rules.sh`, `gen-*.sh`, `tasks.sh`, `shot.mjs`) · `docs/VERSIONS.md`.

## Kebiasaan penting
- Rute backend hanya lewat `api.HandlerWithOptions` di `module.go`; jangan `r.Get(...)`. Tag baru di OpenAPI = paket modul baru di `internal/modules/registry.go`.
- Hasil generate (`api.gen.go`, `internal/db/gen`, `src/lib/api-generated`, `internal/spec/openapi.yaml`) jangan diedit; ubah sumber lalu `make generate` dan commit.
- Tes backend memakai DB `takmirin_test` (`make test-api` memigrasikannya). Tes web: `make test-web`.
- Bila `make check` menolak sesuatu, perbaiki kodenya; jangan melonggarkan `scripts/check-rules.sh`.

## Bahasa
UI & dokumen: Indonesia. Identifier kode: Inggris.

## Desain
Kode UI ditulis langsung sebagai TSX di `apps/web/src` (tugas `*-ui`, eksekutor Claude Design). Brief visual & token: `design/PROMPT.md` bagian A1, A4, A5 saja (bagian kanvas/fase sudah tidak berlaku). Bukti visual: `make shot` → `design/screens/<id>/`.
