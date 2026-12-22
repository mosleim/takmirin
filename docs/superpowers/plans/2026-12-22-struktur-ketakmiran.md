# Struktur Ketakmiran: Rencana Implementasi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (atau superpowers:subagent-driven-development). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Struktur memuat dewan, pengurus harian, dan seksi; pemegang jabatan boleh nama saja, berurutan dan berketerangan; tampil sebagai bagan hirarki di desktop.

**Architecture:** Kolom `positions.category`; `position_assignments` menerima `member_id` atau `holder_name`, plus `note` dan `sort_order`. Kontrak OpenAPI diubah lalu kode di-generate. Di web, satu fungsi murni membagi pohon jabatan ke tiga kelompok; dipakai layar kelola dan halaman publik.

**Tech Stack:** Go, PostgreSQL, sqlc, oapi-codegen, Orval, React, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-struktur-ketakmiran-design.md`

## Global Constraints
- Perintah hanya lewat `make` / Docker. Bila port bentrok dengan checkout utama, ubah `*_HOST_PORT` di `.env` worktree.
- Kontrak hanya di `packages/openapi/openapi.yaml`; sesudah mengubahnya atau SQL: `make generate`, hasilnya di-commit, tidak diedit tangan.
- Handler → service → repository; setiap query difilter `org_id`; setiap tulis memanggil `audit.Record` dalam transaksi yang sama.
- Web: hanya hook di `src/hooks/*` yang menyentuh `api-generated`; 360px tanpa scroll horizontal; aksi utama di StickyActionBar.
- UI berbahasa Indonesia; identifier Inggris. Nama orang asli tidak masuk repo (tes dan seed memakai nama rekaan).
- Kategori: `dewan|harian|seksi`, default `harian`. `holder_name` 1..200 (di-trim), `note` 0..200, `sort_order` 0..100000.

## Review Focus
1. `holder_name` hanya spasi → 422, tidak tersimpan (Task 2).
2. PATCH jabatan tanpa `category` tidak mengembalikannya ke `harian` (Task 1).
3. Jabatan yang induknya beda kelompok tetap tampil, sebagai akar kelompoknya (Task 4).
4. Organisasi lama (semua `harian`) melihat pohon yang sama seperti sebelumnya (Task 4).
5. Pemegang lama dengan `sort_order` sama/0: urutan tampil stabil (tanggal mulai, nama) dan tombol naik/turun tetap bekerja (Task 2, 3).

---

### Task 1: Kelompok jabatan (API)

**Files:**
- Create: `packages/db/migrations/000010_position_category.{up,down}.sql`
- Modify: `packages/db/queries/structure.sql` (CreatePosition, UpdatePosition), `packages/db/queries/site.sql` (ListPublicPositions), `packages/openapi/openapi.yaml`, `apps/api/internal/modules/structure/service.go`, `apps/api/internal/modules/site/service.go`
- Test: `apps/api/internal/modules/structure/structure_test.go`, `apps/api/internal/modules/site/site_test.go`

**Interfaces:**
- Produces: skema `PositionCategory` (string enum); field `category` wajib pada `Position` dan `PublicPosition`, opsional pada `CreatePositionRequest` / `UpdatePositionRequest`.

- [ ] **Step 1: Tes gagal** `TestPositionCategory`: buat tanpa `category` → `"harian"`; buat `dewan` → `"dewan"`; `"lain"` → 400/422 sesuai validator yang ada; PATCH `{"title":"X"}` pada jabatan `seksi` → tetap `"seksi"`; `/org-chart` memuat `category`. Di `site_test.go`: org-chart publik memuat `category`.
- [ ] **Step 2:** `make test-api` → FAIL pada tes baru.
- [ ] **Step 3: Implementasi.** Migrasi: `ADD COLUMN category text NOT NULL DEFAULT 'harian' CHECK (category IN ('dewan','harian','seksi'))`; down `DROP COLUMN`. Perbarui query, kontrak, `toPosition`, `positionView` (audit), `CreatePosition`, `UpdatePosition`, dan pemetaan publik. `make generate`.
- [ ] **Step 4:** `make test-api` → PASS.
- [ ] **Step 5: Commit** `feat(struktur): kelompok jabatan dewan/harian/seksi`.

### Task 2: Pemegang nama saja, keterangan, urutan (API)

**Files:**
- Create: `packages/db/migrations/000011_assignment_holder.{up,down}.sql`
- Modify: `packages/db/queries/structure.sql`, `packages/db/queries/site.sql`, `packages/openapi/openapi.yaml`, `structure/service.go`, `structure/handler.go` (bila perlu untuk kunci yang dikirim), `site/service.go`
- Test: `structure_test.go`, `site_test.go`

**Interfaces:**
- Produces:
  - `PositionHolder`: `member_id` (nullable, wajib ada), `full_name`, `note`, `sort_order`, sisanya tetap.
  - `PublicHolder`: tambah `note`.
  - `CreateAssignmentRequest`: `member_id?`, `holder_name?`, `note?`, `sort_order?`; hanya `start_date` wajib.
  - `UpdateAssignmentRequest`: tambah `holder_name`, `note`, `sort_order`.
  - `Assignment`: `member_id` nullable; tambah `holder_name` nullable, `note`, `sort_order`.

- [ ] **Step 1: Tes gagal** `TestNameOnlyHolder`:
  - POST `{holder_name:"Kepala KUA Contoh", start_date, note:"Camat"}` → 201; bagan: `member_id` null, `full_name` = nama itu, `photo_url` null; jumlah baris `members` tidak bertambah; `audit_logs` bertambah.
  - `member_id` dan `holder_name` bersamaan, atau keduanya kosong, atau `holder_name:"   "` → 422 pada `member_id` / `holder_name`.
  - nama sama (beda kapital) masih aktif di jabatan sama → 409 "Nama sudah menjabat pada jabatan ini"; setelah diakhiri → 201.
  - PATCH `holder_name` pada penetapan anggota → 422; PATCH `note` + `sort_order` → tersimpan.
- [ ] **Step 2: Tes gagal** `TestHolderOrder`: tanpa `sort_order`, tiga pemegang berurutan sesuai pembuatan; PATCH `sort_order` membalik urutan; `sort_order` sama → urut tanggal mulai lalu nama.
- [ ] **Step 3: Tes gagal**: publik memuat pemegang nama saja + `note`, tanpa data kontak; org lain tidak melihatnya (`TestStructureIsolatedByOrg` diperluas).
- [ ] **Step 4:** `make test-api` → FAIL.
- [ ] **Step 5: Migrasi.**
  ```sql
  ALTER TABLE position_assignments
    ALTER COLUMN member_id DROP NOT NULL,
    ADD COLUMN holder_name text,
    ADD COLUMN note text NOT NULL DEFAULT '',
    ADD COLUMN sort_order int NOT NULL DEFAULT 0,
    ADD CONSTRAINT position_assignments_holder_ck CHECK (num_nonnulls(member_id, holder_name) = 1);
  CREATE UNIQUE INDEX position_assignments_open_name_uq ON position_assignments (position_id, lower(holder_name))
    WHERE deleted_at IS NULL AND end_date IS NULL AND holder_name IS NOT NULL;
  UPDATE position_assignments pa SET sort_order = r.n FROM (
    SELECT a.id, row_number() OVER (PARTITION BY a.position_id ORDER BY a.start_date, m.full_name, a.id) AS n
    FROM position_assignments a JOIN members m ON m.id = a.member_id) r
  WHERE pa.id = r.id;
  ```
  Down: hapus permanen baris nama-saja yang sudah soft delete; `RAISE EXCEPTION 'masih ada pemegang jabatan tanpa data anggota; hapus dulu lewat aplikasi'` bila masih ada yang hidup; lalu balikkan kolom, constraint, index.
- [ ] **Step 6: Query dan service.** `ListHoldersByPeriod` dan `ListPublicHolders`: `LEFT JOIN members`, `COALESCE(m.full_name, pa.holder_name) AS full_name`, buang baris yang anggotanya terhapus, `ORDER BY pa.sort_order, pa.start_date, full_name, pa.id`. Tambah `NextAssignmentOrder :one` (`COALESCE(max(sort_order),0)+1` per jabatan) dan `ActiveNameAssignmentExists :one`. `Create/UpdateAssignment` menegakkan aturan Step 1; `assignmentView` memuat tiga field baru. Kontrak diperbarui, `make generate`.
- [ ] **Step 7:** `make test-api` → PASS. `make migrate-down` (dua kali) lalu `make migrate` pada DB dev tanpa data nama-saja → sukses.
- [ ] **Step 8: Commit** `feat(struktur): pemegang jabatan nama saja, keterangan, urutan`.

### Task 3: Form kelola (web)

**Files:**
- Modify: `components/organisasi/PositionFormSheet.tsx`, `components/organisasi/PositionAssignSheet.tsx`, `routes/organisasi/pages/organisasi_struktur.tsx` (meneruskan kategori induk)
- Create: `components/organisasi/HolderEditRow.tsx`
- Test: `routes/organisasi/organisasi.test.tsx`

**Interfaces:**
- Consumes: kontrak Task 1-2 lewat hook di `hooks/usePositions.ts` (`useCreateAssignment`, `useUpdateAssignment`).

- [ ] **Step 1: Tes gagal** (msw, periksa body permintaan):
  - form jabatan punya select "Kelompok" (Dewan / Pengurus harian / Seksi); anak jabatan memakai kelompok induk; body memuat `category`.
  - sheet pemegang: pilihan "Anggota" | "Jabatan luar"; mode luar mengirim `{holder_name, note, start_date}` tanpa `member_id`; "Urutan" kosong tidak dikirim; tombol "Tetapkan" nonaktif bila nama hanya spasi.
  - baris pemegang: "Ubah" menyimpan `note` (dan `holder_name` hanya untuk nama saja); "Naik"/"Turun" mem-PATCH `sort_order` = indeks baru (1..n) untuk baris yang berubah, juga saat semua 0.
- [ ] **Step 2:** `make test-web` → FAIL.
- [ ] **Step 3:** Implementasi. Pemilih mode memakai dua tombol `aria-pressed`; `HolderEditRow` memuat satu pemegang (tampil, ubah, naik, turun, cabut). Judul bagian "Tugaskan anggota" menjadi "Tambah pemegang".
- [ ] **Step 4:** `make test-web` → PASS.
- [ ] **Step 5: Commit** `feat(web): form kelompok dan pemegang jabatan luar`.

### Task 4: Bagan hirarki dan daftar berkelompok (web)

**Files:**
- Create: `lib/groupPositions.ts`, `lib/groupPositions.test.ts`
- Modify: `components/organisasi/OrgTree.tsx`, `OrgTree.css`, `routes/organisasi/pages/organisasi_struktur.tsx`
- Test: `organisasi.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  type Groupable<T> = { id: string; category: 'dewan' | 'harian' | 'seksi'; sort_order: number; children?: T[] }
  export function groupPositions<T extends Groupable<T>>(tree: T[]): { dewan: T[]; harian: T[]; seksi: T[] }
  ```
  `dewan` dan `harian` berupa pohon (anak hanya sekelompok; yang induknya beda kelompok menjadi akar); `seksi` datar; semua urut `sort_order` sepanjang pohon.

- [ ] **Step 1: Tes gagal** `groupPositions.test.ts`: tiga kelompok terpisah; anak `seksi` di bawah Ketua keluar ke `seksi`; `harian` di bawah induk `dewan` menjadi akar `harian`; semua `harian` → pohon sama dengan masukan; tidak ada id yang hilang atau ganda.
- [ ] **Step 2: Tes gagal** halaman: ponsel menampilkan judul "Dewan", "Pengurus harian", "Seksi" dan chip "Semua/Dewan/Harian/Seksi" yang menyaring; pemegang bernomor bila lebih dari satu dan `note` tampil; desktop menampilkan teks "Garis utuh: komando. Garis putus-putus: nasihat." hanya bila ada dewan; hanya-`harian` → tanpa judul kelompok dan tanpa chip.
- [ ] **Step 3:** `make test-web` → FAIL.
- [ ] **Step 4:** Implementasi. Ponsel: daftar kartu berkelompok (menggantikan pohon lipat). `lg`: pohon `.org-h` untuk dewan (modifier `.org-dashed` → `border-style: dashed`), garis tegak, pohon `.org-h` harian, garis tegak, grid seksi `repeat(auto-fit, minmax(11rem, 1fr))`. Menu "Kelola" tetap di tiap kartu. Sesuaikan tes pohon lama.
- [ ] **Step 5:** `make test-web` → PASS.
- [ ] **Step 6: Commit** `feat(web): bagan hirarki ketakmiran`.

### Task 5: Halaman publik

**Files:**
- Modify: `components/publik/PublicOrgTree.tsx`, `routes/publik/pages/struktur.tsx`
- Test: `routes/publik/publik.test.tsx`

**Interfaces:**
- Consumes: `groupPositions` (Task 4), `PublicPosition.category`, `PublicHolder.note`.

- [ ] **Step 1: Tes gagal**: judul tiga kelompok; `note` tampil; dua pemegang bernama sama tidak memicu peringatan key React; tanpa tombol "Kelola".
- [ ] **Step 2:** `make test-web` → FAIL.
- [ ] **Step 3:** Ponsel: daftar berkelompok. `lg`: susunan bagan yang sama dengan Task 4, container `lg:max-w-6xl`. Kartu tetap `data-testid="public-position"`.
- [ ] **Step 4:** `make test-web` → PASS.
- [ ] **Step 5: Commit** `feat(web): struktur publik berkelompok`.

### Task 6: Data demo dan verifikasi

**Files:**
- Modify: `apps/api/cmd/seed/blocks.go` (kelompok seksi, satu jabatan dewan dengan satu pemegang nama saja rekaan)

- [ ] **Step 1:** Perbarui seed; jalankan `make reset-db` → sukses.
- [ ] **Step 2:** `make check && make test && make generate && git status --porcelain` → lulus, tidak ada perubahan hasil generate yang belum di-commit.
- [ ] **Step 3:** `make shot ID=17-struktur PATHS=/organisasi/struktur` (dan path publik org demo) → tanpa baris OVERFLOW di 360x640 dan 1280x800; periksa PNG.
- [ ] **Step 4: Commit** `feat(seed): contoh struktur ketakmiran + bukti tampilan`.
