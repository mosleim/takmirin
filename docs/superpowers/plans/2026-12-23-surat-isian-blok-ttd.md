# Surat: isian khusus, blok tata letak, penandatangan otomatis

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Membuat surat dari template cukup dengan mengisi formulir.

**Architecture:** Definisi isian disalin dari template ke surat (jsonb). Blok tata letak adalah tabel Tiptap beratribut `data-layout`. `{{nama:Jabatan}}` diisi dari struktur periode aktif saat render.

**Tech Stack:** Go (sqlc, oapi-codegen), React + Tiptap 2.11.5, Orval. Tanpa dependensi baru.

**Spec:** `docs/superpowers/specs/2026-12-23-surat-isian-blok-ttd-design.md`

## Global Constraints

- Semua perintah lewat Docker/`make`; kontrak hanya di `packages/openapi/openapi.yaml` lalu `make generate`; hasil generate di-commit, tidak diedit tangan.
- Setiap query difilter `org_id`; setiap tulis memanggil `audit.Record` dalam transaksi yang sama.
- `fetch` hanya di `src/lib/api-mutator.ts`; halaman memakai hooks di `src/hooks`.
- UI Indonesia; mobile-first 360px tanpa gulir horizontal.
- Repo publik: tanpa nama pengurus asli di kode, tes, seed, atau tangkapan layar.
- `git add` dengan path eksplisit; jangan commit berkas `core`.

## Review Focus

- Jabatan berisi `&` atau tanda petik: tetap cocok setelah HTML di-escape.
- Nilai isian berisi `<script>` atau `{{nomor}}`: tercetak apa adanya, tidak dieksekusi atau diisi ulang.
- Template dihapus setelah surat dibuat: draf tetap bisa disimpan, diajukan, disetujui.
- Surat dan template lama (tanpa isian, tabel bergaris): hasil PDF tidak berubah.
- Pratinjau saat formulir belum lengkap: ada pesan yang terlihat.

---

### Task 1: Pratinjau PDF tidak boleh gagal diam-diam

**Files:** Modify `apps/web/src/components/surat-keluar/LetterOutForm.tsx`; Test `apps/web/src/routes/surat-keluar/surat-keluar.test.tsx`.

- [ ] Tes gagal: di halaman surat baru, klik "Pratinjau PDF" dengan Penerima kosong → muncul toast yang memuat "Lengkapi isian", fokus di input Penerima, tidak ada POST `/letters-out`, jendela baru ditutup.
- [ ] `onPreview`: bila `form.trigger()` gagal, tutup jendela, `toast.error('Lengkapi isian yang ditandai sebelum pratinjau.')`, dan fokus ke isian pertama yang salah (termasuk `body_html`, seperti `onAskSubmit`).
- [ ] `make test-web`, commit `fix(web): pratinjau surat memberi tahu isian yang kurang`.

### Task 2: Isian khusus di backend

**Files:** Create `packages/db/migrations/000014_letter_fields.{up,down}.sql`, `apps/api/internal/modules/lettersout/fields.go`; Modify `packages/db/queries/lettersout.sql`, `packages/openapi/openapi.yaml`, `lettersout/{handler,service,render}.go`; Test `lettersout/{render_test,lettersout_test}.go`.

**Produces:**
- Kolom: `letter_templates.fields jsonb NOT NULL DEFAULT '[]'`; `letters_out.fields jsonb NOT NULL DEFAULT '[]'`; `letters_out.field_values jsonb NOT NULL DEFAULT '{}'`.
- Skema `LetterField {key: ^[a-z0-9_]{1,40}$, label: 1..80, type: text|long_text|date|time, required: boolean}`.
- `LetterTemplate.fields: LetterField[]` (selalu ada); Create/Update template: `fields?` maks 20, kunci unik.
- `LetterOut.fields: LetterField[]` (hanya baca), `LetterOut.field_values: {[key]: string}`; Create/Update surat: `field_values?` (maks 2000 huruf per nilai).

Aturan:
- Buat surat: `fields` disalin dari template. Ubah: bila `template_id` berubah, salin definisi template baru; bila sama dan isi merujuk kunci yang belum ada sementara template masih hidup, tambahkan definisinya. Template terhapus yang `template_id`-nya tidak berubah diterima.
- `{{isian.k}}` sah hanya bila `k` ada di definisi (template: definisinya sendiri; surat: definisi surat). Selain itu 422 "Placeholder tidak dikenal".
- `date` = `YYYY-MM-DD`, `time` = `HH:MM`, selain itu 422 di `field_values.<key>`. Kunci tak terdefinisi dibuang.
- Render: tanggal "Jumat, 25 Desember 2026"; jam "19.30"; teks panjang `\n` → `<br>`; semua di-escape; satu kali penggantian. Kosong: pratinjau "……", PDF final "".
- Submit menolak isian wajib yang kosong dengan `FieldError{field: "field_values.<key>", message: "<label> wajib diisi"}`.

- [ ] Tes gagal dulu untuk tiap aturan di atas, plus Review Focus 2 dan 3.
- [ ] Implementasi, `make generate`, `make test-api`, `make check`, `make spec-lint`; commit `feat(api): isian khusus per templat surat`.

### Task 3: Penandatangan otomatis dan blok tata letak di backend

**Files:** Modify `platform/sanitize/sanitize.go`, `platform/pdf/pdf.go`, `packages/db/queries/lettersout.sql`, `lettersout/{service,render}.go`; Test `sanitize_test.go`, `render_test.go`, `lettersout_test.go`.

- Sanitizer: tambah hanya `data-layout` pada `table`, nilai `^(kepala|baris|polos|ttd)$`.
- CSS `LetterLayout` (hanya selektor `table[data-layout]`, supaya tabel biasa dan lembar pengesahan tidak berubah): lebar 100%, `table-layout:fixed`, tanpa garis, `vertical-align:top`, `p{margin:0}`; `baris`: kolom 1 = 3.5cm, kolom 2 = .5cm; `kepala`: kolom 1 = 60%; `ttd`: rata tengah.
- `{{nama:Jabatan}}` (jabatan 1..120 huruf) sah di template dan surat.
- Query baru `ListActivePeriodOfficers(org_id, today)` → `(title, name)`; `name` = nama anggota atau `holder_name`; hanya penugasan `end_date` kosong atau `>= today` (zona waktu organisasi), baris terhapus diabaikan; urut `positions.sort_order, title, id`, lalu `assignments.sort_order, start_date, id`.
- Pencocokan: `html.UnescapeString` lalu `strings.EqualFold` setelah `TrimSpace`; baris pertama yang cocok dipakai.
- Tidak ada: pratinjau mencetak "(Jabatan: belum terisi)"; Submit dan Approve menolak 422 "Jabatan <X> belum terisi di periode aktif" (field `body_html`).

- [ ] Tes gagal dulu (termasuk Review Focus 1 dan 4), implementasi, `make generate`, `make test-api`, `make check`; commit `feat(api): blok tata letak dan nama penandatangan dari struktur`.

### Task 4: Isian khusus di web

**Files:** Modify `components/surat-keluar/{TemplateForm,LetterOutForm}.tsx`, `letterSchema.ts`, `labels.ts`, `RichTextEditor.tsx`; Create `components/surat-keluar/{FieldDefList,FieldValueInputs}.tsx`; Test `surat-keluar.test.tsx`.

**Produces:** `RichTextEditor` menerima `extraPlaceholders?: {name,label,hint}[]`.

- Form template: daftar "Isian" (label, jenis: Teks / Teks panjang / Tanggal / Jam, Wajib, hapus, tambah; maks 20). Kunci dibuat dari label saat ditambahkan (huruf kecil, selain `a-z0-9` jadi `_`, maks 40, unik dengan akhiran `_2`) dan tidak berubah saat label diganti.
- Menu "Sisipkan" memuat isian sebagai `{{isian.<key>}}`.
- Form surat: satu kontrol per isian (`input`, `textarea`, `date`, `time`), definisi dari surat tersimpan atau dari template yang dipilih; ganti template mempertahankan nilai berkunci sama; galat server `field_values.<key>` tampil di kontrolnya.
- Validasi klien menerima `isian.*` dan `nama:*` (server yang memeriksa kuncinya).

- [ ] Tes gagal dulu, implementasi, `make test-web`, `make check`; commit `feat(web): isian khusus di templat dan surat`.

### Task 5: Sisipkan blok di editor

**Files:** Create `components/surat-keluar/{blocks.ts,BlockSheet.tsx}`; Modify `RichTextEditor.tsx`, `RichTextEditor.css`; Test `surat-keluar.test.tsx`, `blocks.test.ts`; Modify `docs/` petunjuk pengguna bila ada bagian surat.

- Ekstensi `Table` diperluas atribut `layout` ↔ `data-layout` (bertahan pada muat-simpan).
- Tombol "Sisipkan blok": "Kepala surat", "Baris label", "Tabel tanpa garis", "Tanda tangan".
- `kepala`: kiri Nomor `{{nomor}}`, Lampiran "-", Perihal `{{perihal}}`; kanan `{{tanggal}}`, "Kepada Yth.", `{{penerima}}`, "di Tempat".
- `ttd`: pilih 1–3 kolom; tiap kolom isian jabatan dengan saran dari `usePositions` periode aktif (tetap bisa diketik bila daftar tidak dapat dimuat); tiap sel: teks jabatan, tiga `<p><br></p>`, `{{nama:<jabatan>}}`.
- Editor menampilkan garis putus-putus untuk `table[data-layout]`.

- [ ] Tes gagal dulu (HTML hasil tiap blok, atribut bertahan), implementasi, `make test-web`, `make check`, tangkapan 360px ke `design/screens/surat-blok/`; commit `feat(web): sisipkan blok tata letak dan tanda tangan`.
