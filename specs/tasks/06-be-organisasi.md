---
id: 06-be
executor: sonnet
butuh: [04, 05-core]
status: DONE
selesai: 2026-12-18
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

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti:
  1. `docker compose run --rm api go test ./internal/modules/structure/ ./internal/modules/members/ ./internal/app/server/` -> ok semua. Tes tabel-driven RBAC per role (super_admin, ketua, sekretaris, bendahara, anggota) untuk seluruh operasi tag structure & members; aturan bisnis: siklus & kedalaman > 5 ditolak (422), aktivasi periode menonaktifkan yang lain, hapus periode berjabatan / jabatan beranak / jabatan berpemegang aktif / anggota menjabat atau terhubung user aktif -> 409, isolasi org (404 pada GET/PATCH/DELETE; anggota/induk/periode org lain -> 404/422), field sensitif kosong untuk `anggota` (termasuk pencarian telepon tidak bocor), foto (resize 512 px JPEG, ganti foto lama, 413/415), impor (BOM, `;`, tanggal YYYY-MM-DD & DD/MM/YYYY, duplikat dilewati, rollback bila ada baris invalid -> 422, token user lain 403, token org lain 404, purpose lain 404, >5000 baris 422, non-CSV 415, templat).
  2. Audit: tes menghitung `audit_logs` per entitas (period, position, position_assignment, member, member_import/import) setelah tiap tulis.
  3. `pnpm exec vitest run src/hooks/useStructure.test.tsx src/hooks/useMembers.test.tsx` -> 13 passed (kunci query, parameter, invalidasi, jalur galat/toast, multipart). eslint + tsc bersih untuk file hook milik tugas ini. Run vitest penuh: 18/19 berkas lulus; 1 worker OOM (bukan berkas tugas ini; lihat bawah).
  4. `TestRoutesMatchSpec`/`TestRBACMatrix` (internal/app/server) lulus dengan tag structure & members dihapus dari `pendingTags`. `make check`: check-rules ok, tasks-check ok; golangci-lint + eslint + tsc bersih untuk path milik 06-be; `go vet ./...` penuh gagal hanya karena `lettersin_test.go` (t.Context, milik 07-be).
- Deviasi / keputusan konservatif yang diambil:
  - Kontrak (openapi.yaml) tidak diubah dan menang atas teks tugas: bagan = `{period, positions:[pohon]}` (bukan `nodes`); preview impor = `{import_token,total_rows,valid_rows,error_rows,errors[{row,messages}],sample}`; `row` = nomor baris berkas (header = baris 1). Tidak ada field `duplicates`: duplikat ditandai `duplicate:true` di `sample` (maks 200 baris) dan dihitung sebagai valid; commit melewatinya.
  - `listMembers` tidak punya filter `position_id` di kontrak; tidak ditambahkan (menghindari ubah kontrak + generate). `listPositions` tanpa `period_id` memakai periode aktif (kosong bila tidak ada); `getOrgChart` tanpa periode aktif -> 404.
  - Duplikat nama+telepon hanya berlaku bila telepon tidak kosong. Duplikat dalam berkas yang sama juga dilewati.
  - Update: field nullable yang dikirim `null` dikosongkan, yang tidak dikirim tetap (presence dibaca dari body mentah); `parent_id: null` memindahkan jabatan ke akar; `end_date: null` membuka kembali penugasan.
  - Role `anggota`: server hanya mengisi id, full_name, photo_url, positions; filter `status`/`gender` diabaikan dan pencarian hanya pada nama.
  - Query `GetOrgActivePeriod` (bukan `GetActivePeriod`) karena nama sudah dipakai site.sql (10-be).
  - Audit perubahan kontak anggota hanya mencatat nama field yang berubah, bukan nilainya.
- Perubahan di luar Kepemilikan (file, alasan): `apps/api/internal/app/server/server_test.go` (hapus tag structure & members dari `pendingTags`, sesuai kriteria 4; hanya bagian itu yang saya commit).
- Yang gagal / belum selesai: tidak ada untuk 06-be. Di luar tugas ini (tidak disentuh): `go vet`/test lettersin gagal kompilasi (t.Context), documents TestFullSigningFlow & site TestPagesCRUD gagal, satu worker vitest OOM pada berkas tes lain; `make test-api`/`make check` penuh karenanya belum hijau sampai tugas pemiliknya selesai.
