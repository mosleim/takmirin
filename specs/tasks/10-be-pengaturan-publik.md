---
id: 10-be
executor: sonnet
butuh: [04, 05-core]
status: TODO
selesai:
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

- Status akhir: <!-- DONE | PARTIAL; samakan dengan front-matter -->
- Tanggal:
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
- Deviasi / keputusan konservatif yang diambil:
- Perubahan di luar Kepemilikan (file, alasan):
- Yang gagal / belum selesai (wajib bila PARTIAL):
