---
id: 06-be
executor: sonnet
butuh: [04, 05-core]
status: TODO
selesai:
---
# 06-be — ORGANISASI — backend + hooks (structure, members)

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 04, 05-core (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `apps/api/internal/platform/README.md`, tugas 03 (tabel periods, positions, members, position_assignments), tugas 02 (tag `structure`, `members`)

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Backend: `apps/api/internal/modules/{structure,members}/**` (kecuali `api/api.gen.go`), `packages/db/queries/{structure,members}.sql`.
Web (non-visual): `apps/web/src/hooks/{usePeriods,usePositions,useOrgChart,useMembers,useMemberImport}.ts` (+ tes).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Backend

### structure
- `periods`: CRUD; `activatePeriod` menonaktifkan periode lain dalam satu transaksi (partial unique 03 menjaga). Hapus periode hanya bila tidak punya jabatan (409 `CONFLICT` bila ada).
- `positions`: CRUD jabatan per periode, pohon via `parent_id`. Aturan: induk harus di periode yang sama; tidak boleh siklus (periksa rantai induk); kedalaman maks 5; hapus jabatan hanya bila tanpa anak dan tanpa penugasan aktif (409). `listPositions?tree=true` mengembalikan pohon bersarang; `false` daftar datar berurut `sort_order`.
- `assignments`: `createAssignment` (`member_id, start_date, end_date?`) — satu anggota boleh memegang banyak jabatan; duplikat aktif pada jabatan sama → 409. `updateAssignment` (mengakhiri dengan `end_date`), `deleteAssignment`.
- `getOrgChart?period_id`: default periode aktif; keluaran pohon: `{period, nodes:[{id,title,holders:[{member_id,full_name,photo_url}],children:[...]}]}`. Untuk role `anggota` tidak ada kontak.
- Semua tulis → audit.

### members
- CRUD anggota dengan `q` (trigram pada `full_name`, `member_no`, `phone`), filter `status`, `position_id`, `sort` allowlist `full_name,-full_name,created_at,-created_at`. Respons `photo_url` = `/api/v1/files/{id}` atau null. Role `anggota` → field dibatasi (overview §7); server mengosongkan field sensitif, bukan menyembunyikan di klien.
- `uploadMemberPhoto` (png/jpg/webp ≤ 2 MB → resize maks 512 px, re-encode JPEG kualitas 85 untuk menghapus EXIF; ganti foto lama).
- `deleteMember`: soft delete; ditolak (409) bila punya penugasan aktif atau terhubung ke user aktif.
- **Impor CSV**: kolom header (case-insensitive, urutan bebas): `nama_lengkap` (wajib), `no_anggota`, `jenis_kelamin` (L/P), `tanggal_lahir` (`YYYY-MM-DD` atau `DD/MM/YYYY`), `telepon`, `email`, `alamat`, `tanggal_bergabung`, `status` (aktif/nonaktif → active/inactive). Dukung delimiter `,` atau `;`, BOM UTF-8, maks 5.000 baris, 5 MB. `previewMemberImport`: simpan file (`purpose=import_csv`), parse, kembalikan `{import_token (=file id), total, valid, rows:[{line, data, errors[]}] (maks 200 baris pratinjau), duplicates}`. Duplikat = `no_anggota` sama atau (`nama_lengkap` sama persis + `telepon` sama) dengan data yang ada. `commitMemberImport`: parse ulang file dari token (milik user & org yang sama), semua-atau-tidak-sama-sekali dalam satu transaksi (jika ada baris tidak valid → 422 dengan daftar), lewati duplikat dan laporkan `{created, skipped}`; audit `import`. `downloadMemberImportTemplate` → CSV contoh dengan 2 baris.

## Hooks web (bagian non-visual dari fitur ini; milik tugas ini, bukan tugas `-ui`)
- Hooks (`src/hooks`): `useMembersList(params)`, `useMember(id)`, `useCreateMember()`, `useUpdateMember()`, `useDeleteMember()`, `useUploadMemberPhoto()`, `useMemberImportPreview()`, `useMemberImportCommit()`, `usePeriods()`, `usePositionsTree(periodId)`, `useOrgChart(periodId)`, dst. Semua membungkus hook Orval, melakukan invalidasi kunci query terkait, dan menampilkan toast sukses/gagal (`ApiError.detail`).

Aturan hook: tiap hook membungkus hook Orval dari `@/lib/api-generated` (hanya `src/hooks/*` yang boleh mengimpornya), menambah invalidasi kunci query terkait, toast sukses/gagal (`ApiError.detail`) bila mutasi, dan penamaan domain. Tanpa context/store global. Setiap hook punya tes Vitest + MSW (handler dari tipe Orval): kunci query, invalidasi setelah mutasi, penerjemahan parameter, jalur galat. Tugas `-ui` memakai hook ini apa adanya.

## Kriteria penerimaan
1. `make test-api`: test tabel-driven RBAC untuk semua operasi tag ini (tiap role); test aturan bisnis: siklus jabatan ditolak, kedalaman > 5 ditolak, aktivasi periode menonaktifkan yang lain, penghapusan terlarang → 409, isolasi org (user org B tidak bisa membaca/ubah data org A → 404), field sensitif kosong untuk `anggota`, impor: BOM, `;`, format tanggal ganda, duplikat dilewati, rollback saat ada baris invalid, token milik org lain ditolak.
2. Semua tulis tercatat di `audit_logs` (diverifikasi test).
3. `make test-web`: tes hook (MSW) sesuai bagian "Hooks web".
4. `make verify` (tanpa e2e) hijau; `TestRoutesMatchSpec` tidak lagi mengecualikan tag `structure` dan `members`.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: <!-- DONE | PARTIAL; samakan dengan front-matter -->
- Tanggal:
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
- Deviasi / keputusan konservatif yang diambil:
- Perubahan di luar Kepemilikan (file, alasan):
- Yang gagal / belum selesai (wajib bila PARTIAL):
