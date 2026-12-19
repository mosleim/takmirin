# Versi dipin

Sumber kebenaran: `apps/api/go.mod`, `pnpm-lock.yaml`, `docker/Dockerfile.tools`. Daftar ini merangkum dan mencatat alasan bila menyimpang dari spek.

## Runtime & image
| Komponen | Versi | Catatan |
|---|---|---|
| Go | 1.23 (`golang:1.23-bookworm`, `GOTOOLCHAIN=local`) | `go` directive 1.23; modul yang butuh Go lebih baru tidak dipakai |
| Node | 22.12.0 (image tools), `node:22-bookworm-slim` (web) | |
| pnpm | 9.15.0 | dipasang via `npm i -g`, bukan corepack |
| PostgreSQL | `postgres:16-alpine` | ekstensi `citext btree_gist pgcrypto` |
| Playwright (service `e2e`) | `mcr.microsoft.com/playwright:v1.49.1-jammy` + `playwright-core@1.49.1` | versi paket harus sama dengan image |
| Postgres (compose prod) | `postgres:16-alpine` | DB eksternal bagi image; nginx tidak dipakai lagi |
| golang-migrate (library, di biner server) | `v4.18.1` | `server migrate` / `AUTO_MIGRATE` |

## Perkakas (image `takmirin/tools`)
oapi-codegen v2.4.1 · sqlc v1.27.0 · golang-migrate v4.18.1 (tag `postgres`; `migrate -version` mencetak `dev` karena build `go install`) · golangci-lint v1.62.2 · yq v4.44.6 (mikefarah) · @redocly/cli 1.25.15 · sharp-cli 5.1.0 · air v1.61.5 (image api) · jq, poppler-utils, psql dari apt.

## Backend (Go)
chi v5.2.0 · oapi-codegen/runtime v1.1.1 · oapi-codegen/nethttp-middleware v1.0.2 · kin-openapi v0.128.0 · pgx v5.7.2 · golang-jwt v5.2.1 · x/crypto v0.31.0 · chromedp v0.11.2 · pdfcpu v0.9.1 · go-qrcode (pseudo-version 2020-06-17, satu-satunya rilis) · bluemonday v1.0.27 · webpush-go v1.4.0 · imaging v1.6.2 · uuid v1.6.0 · testify v1.10.0 · zerolog v1.33.0.
Dependensi yang belum dipakai kode dijaga oleh `apps/api/tools.go` (build tag `tools`) agar `go mod tidy` tidak membuangnya; hapus entri di sana bila paketnya sudah diimpor kode nyata.

## Frontend
react 19.0.0 · react-dom 19.0.0 · react-router 7.1.1 · @tanstack/react-query 5.62.11 · sonner 1.7.1 · vite 6.0.11 · @vitejs/plugin-react 4.3.4 · tailwindcss + @tailwindcss/vite 4.0.17 · typescript 5.7.2 · orval 7.3.0 · eslint 9.17.0 (flat config) + typescript-eslint 8.19.0 · vitest 3.0.4 + @testing-library/react 16.1.0 + jsdom 25.0.1 · prettier 3.4.2 · @tiptap/{react,pm,starter-kit,extension-underline,extension-text-align,extension-table,extension-table-row,extension-table-header,extension-table-cell} 2.11.5 (editor isi surat keluar, tugas 09-ui) · react-markdown 9.0.3 + remark-gfm 4.0.0 + rehype-sanitize 6.0.0 (isi halaman situs publik, tugas 10-ui; dipin eksak, versi 9.x dipilih karena kompatibel React 19 dan API `skipHtml`/`components` stabil; HTML mentah tidak diaktifkan).

## Penyimpangan dari spek (alasan)
- **tailwind 4.0.17, bukan 4.0.0**: 4.0.0 gagal pada `vite build` ("Cannot convert undefined or null to object").
- **vitest 3.0.4**: vitest 2.x menarik vite 5 ganda sehingga `tsc` gagal mencocokkan tipe plugin dengan vite 6.
- **vite 6.0.11**: opsi `server.allowedHosts` (dibutuhkan agar service `e2e` memakai host `web`) baru ada di vite >= 6.0.9.
- **`pnpm --filter web test`** menjalankan `vitest run` (skrip `test:watch` untuk mode watch): pnpm 9 menolak flag `--run` pada `pnpm test`.
- **Port host dapat diubah** lewat `DB_HOST_PORT`, `API_HOST_PORT`, `WEB_HOST_PORT` di `.env` (default 5433/8080/5173) karena sering bentrok dengan proses lain di mesin dev.
- **Nama project compose `takmirin-dev` / `takmirin-prod`** agar volume tidak bentrok dengan stack lain bernama `takmirin`.
- **`-race`** di `scripts/go-test.sh` dilewati otomatis (dengan peringatan) bila ThreadSanitizer tidak didukung (arm64 dengan VMA 39-bit).
- **oapi-codegen runtime v1.1.1** (`github.com/oapi-codegen/runtime`): dibutuhkan kode hasil generate paket `api` tiap tag (ditambah tugas 02 lewat `go get` + `go mod tidy`).
- **Tiptap 2.11.5 (dipin eksak)**: editor surat keluar di spek 09-ui; seri 2.x dipilih karena stabil dengan React 19 dan paket `@tiptap/extension-*` terpisah untuk tabel/rata teks/garis bawah. Kode dan blok kode dimatikan karena tidak ada di allowlist sanitasi backend.
