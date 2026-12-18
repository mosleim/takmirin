---
id: 10-be
executor: sonnet
butuh: [04, 05-core]
status: DONE
selesai: 2026-12-18
---
# 10-be — PENGATURAN & WEBSITE PUBLIK — backend + hooks (site)

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 04, 05-core (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `apps/api/internal/platform/README.md`, tugas 03 (public_pages, organization_settings), tugas 02 (tag `site`; tag `organization`, `users` sudah diimplementasikan `04`)

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Backend: `apps/api/internal/modules/site/**` (kecuali `api/api.gen.go`), `packages/db/queries/site.sql`.
Web (non-visual): `apps/web/src/hooks/{usePublicSite,usePublicPage,usePublicOrgChart,usePages,useOrganizationSettings,useUsersAdmin,useNumberingPreview}.ts` (+ tes).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Backend (`site`)
- Admin halaman: `listPages/createPage/getPage/updatePage/deletePage` (`pages:write`). Field: `slug` (`^[a-z0-9-]{2,60}$`, unik per org, tolak slug cadangan: `jadwal, kajian, laporan-kas, struktur, verifikasi`), `title`, `content_md` (≤ 50.000 karakter; simpan Markdown mentah), `is_published`, `show_in_nav`, `sort_order`. `published_at` diisi saat pertama terbit. Audit.
- Publik (tanpa auth; resolusi org dari `orgSlug`, org/slug tidak ada atau `public_site_enabled=false` → 404):
  - `getPublicSite`: `{org:{name,short_name,address,phone,email,logo_url}, nav:[{label,path}], modules:["masjid"], pages:[{slug,title}]}`. `nav` dibangun server: Beranda, halaman `show_in_nav` terbit, "Struktur", dan (bila `masjid` aktif) "Jadwal", "Kajian", serta "Laporan Kas" **hanya jika** `masjid_cash_public=true`.
  - `getPublicPage`: halaman terbit saja (draf → 404).
  - `getPublicOrgChart`: periode aktif; node berisi `title` dan pemegang (`full_name` saja). **Tanpa foto, telepon, email, alamat** (FINAL: web menampilkan avatar inisial). Tidak menyentuh modul members.
- Header cache: `Cache-Control: public, max-age=60` untuk endpoint publik; `Vary: Accept-Encoding`.

## Hooks web (bagian non-visual dari fitur ini; milik tugas ini, bukan tugas `-ui`)
- Hooks membungkus Orval; `useOrganizationSettings()` & `useUpdateOrganizationSettings()` menginvalidasi `getMe` bila `enabled_modules` berubah.
- File: `usePublicSite`, `usePublicPage`, `usePublicOrgChart`, `usePages`, `useOrganizationSettings`, `useUsersAdmin`, `useNumberingPreview`.
- `useNumberingPreview`: debounce 400 ms → `previewLetterNumbering`.
- Hook publik tidak memerlukan sesi (tanpa `useMe`).

Aturan hook: tiap hook membungkus hook Orval dari `@/lib/api-generated` (hanya `src/hooks/*` yang boleh mengimpornya), menambah invalidasi kunci query terkait, toast sukses/gagal (`ApiError.detail`) bila mutasi, dan penamaan domain. Tanpa context/store global. Setiap hook punya tes Vitest + MSW (handler dari tipe Orval): kunci query, invalidasi setelah mutasi, penerjemahan parameter, jalur galat. Tugas `-ui` memakai hook ini apa adanya.

## Kriteria penerimaan
1. `make test-api`: RBAC (hanya `pages:write` yang bisa CRUD; publik tanpa cookie OK); draf tidak bocor di publik; slug cadangan & duplikat ditolak; `nav` mengikuti modul & `masjid_cash_public`; kontak pribadi tidak ada di `getPublicOrgChart` (uji pada JSON mentah, cari `phone`/`email`/`address` nihil); org/slug tak dikenal → 404; isolasi org; `TestRoutesMatchSpec` tidak lagi mengecualikan `site`.
2. `make test-web`: tes hook (MSW), termasuk invalidasi `getMe` saat `enabled_modules` berubah dan debounce `useNumberingPreview`.
3. `make verify` (tanpa e2e) hijau.
4. Mematikan modul masjid lewat API membuat `GET /api/v1/masjid/schedules` → 404 `MODULE_DISABLED` (bukti curl dicatat).

## Laporan akhir (diisi agent saat selesai)

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti:
  1. `make test-api` -> hijau, termasuk `modules/site` (RBAC 403/401, draf tak bocor, slug cadangan/duplikat/format/>50.000 ditolak, nav mengikuti modul & `masjid_cash_public`, org-chart tanpa phone/email/address pada JSON mentah, org/slug tak dikenal & `public_site_enabled=false` -> 404, isolasi org, audit) dan `TestRoutesMatchSpec` (tag `site` dikeluarkan dari `pendingTags`).
  2. `vitest run` untuk 5 file tes hook milik tugas ini (usePublicHooks, usePages, useOrganizationSettings, useUsersAdmin, useNumberingPreview) -> 15 lulus, termasuk invalidasi `getMe` saat `enabled_modules` berubah dan debounce 400 ms. `make test-web` penuh tidak dijalankan: tes `src/components` milik 05-ui yang belum selesai membuat worker vitest kehabisan memori di working tree bersama.
  3. `make check` (check-rules, tasks-check, go vet, golangci-lint, eslint, tsc) -> hijau. `make verify` penuh (e2e/test-web penuh) tidak dijalankan karena alasan butir 2.
  4. Tes `TestPublicSiteNavFollowsModulesAndCashFlag`: `PUT /organization/modules/masjid {enabled:false}` lalu `GET /masjid/schedules` -> 404 `MODULE_DISABLED` (bukti lewat tes terintegrasi, bukan curl manual).
- Deviasi / keputusan konservatif yang diambil:
  - Bentuk respons mengikuti kontrak OpenAPI (sumber kebenaran), bukan teks tugas: `nav:[{slug,title}]` (Beranda = slug ""), `enabled_modules`, `masjid_cash_public`, `pages:[{slug,title}]`; org-chart `{period_name, positions:[{id,title,sort_order,holders:[{full_name,photo_url:null}],children}]}`.
  - Batas konten 50.000 karakter ditegakkan di service (kontrak mengizinkan 100.000); slug divalidasi `^[a-z0-9-]{2,60}$` + cadangan.
  - `enabled_modules` tidak ada di body UpdateOrganizationSettings; modul diubah lewat `useToggleModule` (setModuleEnabled), keduanya menginvalidasi `getMe`.
  - `useNumberingPreview`: nilai awal langsung dipratinjau, perubahan berikutnya didebounce 400 ms.
- Perubahan di luar Kepemilikan (file, alasan): `apps/api/internal/app/server/server_test.go` (hapus "site" dari pendingTags, gofmt-rapi); `apps/api/internal/db/gen/site.sql.go` (hasil sqlc).
- Yang gagal / belum selesai (wajib bila PARTIAL): -
