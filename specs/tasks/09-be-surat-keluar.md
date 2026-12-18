---
id: 09-be
executor: sonnet
butuh: [04, 05-core, 08-be]
status: TODO
selesai:
---
# 09-be — SURAT KELUAR — backend + hooks (template, penomoran atomik, alur, PDF)

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 04, 05-core, 08-be (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `apps/api/internal/platform/README.md` (seq, pdf, sanitize, documents.Service), tugas 03 (letter_templates, letters_out, letter_number_counters), tugas 02 (tag `lettersout`)

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Backend: `apps/api/internal/modules/lettersout/**` (kecuali `api/api.gen.go`), `packages/db/queries/lettersout.sql`.
Web (non-visual): `apps/web/src/hooks/{useLettersOut,useLetterTemplates}.ts` (+ tes).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Alur status (FINAL)
`draft` → `submit` → `review` → `approve` → **`signing`** → (semua TTD) → **`published`**; `review` → `reject` → `draft` (dengan `review_note`); `signing` → `void` (Ketua/SA).
- Edit/hapus hanya di `draft`. Mulai `review`, isi surat dibekukan.
- **Nomor dialokasikan saat `approve`** (bukan saat draf): nomor harus tercetak di PDF yang akan ditandatangani. Surat `void` **tetap memegang nomornya** (tercatat, tidak dipakai ulang).
- `published` terjadi otomatis lewat completion hook dari modul documents saat penandatangan terakhir selesai. PDF final surat = `signed_file` dokumen.

## Backend
- `letter_templates` CRUD (HTML disanitasi `sanitize`; placeholder yang diizinkan: `{{nomor}} {{tanggal}} {{perihal}} {{penerima}} {{org}} {{alamat_org}}`; placeholder tak dikenal → 422).
- `createLetterOut/updateLetterOut`: `template_id?` (menyalin `body_html` & `code` sebagai titik awal), `code` (huruf besar `^[A-Z]{1,6}$`), `recipient`, `subject`, `body_html` (disanitasi di server; **jangan percaya klien**), `letter_date`, `signer_ids` (1–6, user aktif ber-`documents:sign`, urut).
- `submitLetterOut`: validasi kelengkapan (penerima, perihal, isi tidak kosong, ≥ 1 penandatangan) → `review`.
- `rejectLetterOut`: `note` wajib → `draft`; notifikasi ke pembuat.
- **`approveLetterOut` (satu transaksi, INTI)**:
  1. `SELECT ... FOR UPDATE` baris surat; pastikan `review`.
  2. Baca setting org (`format`, `scope`, `reset`, `timezone`); `scope_key` = `letters_out` atau `letters_out:{CODE}` (bila `per_code`); `period_key` = tahun / `YYYY-MM` / `all` menurut `reset` dan tanggal surat (zona org).
  3. `seq.Next(...)` → `FormatNumber(format, seq, ctx)`.
  4. Render PDF (`pdf.LetterLayout` dengan kop dari setting + logo + isi dengan placeholder terisi termasuk `{{nomor}}`) **di dalam transaksi** (timeout 20 dtk).
  5. Simpan file (`letter_pdf`), `documents.Service.CreateForLetterOut(...)` (status `signing`, terkunci, penandatangan berurutan).
  6. Update surat: `status=signing`, `number_*`, `document_id`, `approved_at`; audit `approve`; notifikasi ke penandatangan pertama (dilakukan oleh documents).
  Jika langkah apa pun gagal → rollback penuh, **counter tidak naik** (tidak ada nomor bolong).
- `voidLetterOut` (`{reason}` wajib; hanya `signing`): `documents.Service.Cancel`, `status=void`, `void_reason`, nomor tetap; audit `void`.
- `previewLetterOutPdf`: render PDF dengan bertanda air "DRAFT" dan nomor `[BELUM DIBERI NOMOR]` tanpa menaikkan counter; `downloadLetterOutPdf`: `published` → file bertanda tangan; `signing` → PDF tanpa TTD; `draft/review` → 409.
- Completion hook (didaftarkan di `Register`): set `status=published`, `published_at`; notifikasi ke pembuat. Declined hook (penolakan TTD oleh penandatangan): set `status=void`, `void_reason` = alasan penolakan, nomor tetap; notifikasi ke pembuat. `voidLetterOut` memakai `Cancel` yang **tidak** memicu hook, jadi tidak ada pemrosesan ganda.
- `listLettersOut` (`q`, `status`, `from`, `to`, `code`; sort `-letter_date`), `getLetterOut` (+ info dokumen & penandatangan), `listLetterTemplates`, dst.
- Hapus surat `draft` = soft delete (belum bernomor, aman).

## Hooks web (bagian non-visual dari fitur ini; milik tugas ini, bukan tugas `-ui`)
- Hooks: `useLettersOutList`, `useLetterOut`, `useCreateLetterOut`, `useUpdateLetterOut`, `useDeleteLetterOut`, `useSubmitLetterOut`, `useApproveLetterOut`, `useRejectLetterOut`, `useVoidLetterOut`, `useLetterTemplates`, `useCreateLetterTemplate`, dst.

Aturan hook: tiap hook membungkus hook Orval dari `@/lib/api-generated` (hanya `src/hooks/*` yang boleh mengimpornya), menambah invalidasi kunci query terkait, toast sukses/gagal (`ApiError.detail`) bila mutasi, dan penamaan domain. Tanpa context/store global. Setiap hook punya tes Vitest + MSW (handler dari tipe Orval): kunci query, invalidasi setelah mutasi, penerjemahan parameter, jalur galat. Tugas `-ui` memakai hook ini apa adanya.

## Kriteria penerimaan
1. **Penomoran (wajib lulus)**: test konkurensi 50 surat `review` di-`approve` paralel → 50 nomor unik, kontigu 1..50 (per scope/period), tanpa error; test kegagalan: Chromium dipaksa error (renderer fake) pada `approve` → status tetap `review`, counter tidak berubah, `approve` berikutnya mendapat nomor yang sama yang tadi gagal; ganti tahun/bulan → reset sesuai `letter_number_reset`; `per_code` menghasilkan counter terpisah per kode; `unique(org_id,number_text)` tidak pernah tereksekusi pelanggarannya; ubah format di setting tidak mengubah nomor lama; format tanpa `{NOMOR}` ditolak.
2. Alur penuh (test integrasi): draft → submit → approve → TTD 2 penandatangan lewat API documents → `published` otomatis; PDF final berisi nomor, kop, lembar pengesahan. `reject` mengembalikan ke draft dan catatan tampil. `void` oleh Ketua OK, oleh Sekretaris 403. Edit surat non-draft 409. Isi HTML berbahaya (`<script>`, `onerror`) tersanitasi.
3. RBAC per role, isolasi org; `TestRoutesMatchSpec` tidak lagi mengecualikan `lettersout`.
4. Contoh nomor default `001/UM/AHK/XII/2026` terbukti dari test format (`ORG`=`short_name`).
5. `make test-web`: tes hook (MSW). `make verify` (tanpa e2e) hijau.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: <!-- DONE | PARTIAL; samakan dengan front-matter -->
- Tanggal:
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
- Deviasi / keputusan konservatif yang diambil:
- Perubahan di luar Kepemilikan (file, alasan):
- Yang gagal / belum selesai (wajib bila PARTIAL):
