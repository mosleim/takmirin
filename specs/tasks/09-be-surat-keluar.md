---
id: 09-be
executor: sonnet
butuh: [04, 05-core, 08-be]
status: DONE
selesai: 2026-12-18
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

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
  1. Penomoran: `make test-api` → `lettersout` ok. `TestApproveConcurrent50` (50 surat `review` di-approve paralel, 50 goroutine) → nomor unik kontigu 1..50 format `NNN/UM/AHK/XII/2026`, counter akhir 50; `TestApproveFailureRollsBack` (renderer `pdf.New("/nonexistent/chromium")`) → 500, status tetap `review`, counter/dokumen/berkas `letter_pdf` = 0, approve berikutnya mendapat nomor 1; `TestNumberingScopesAndPeriods` → reset yearly/monthly/never, `per_code` counter terpisah, ubah format tidak mengubah nomor lama; `TestFormatWithoutNomorRejectedAndUniqueText` → format tanpa `{NOMOR}` 422 (PATCH `/organization/settings`), pelanggaran `unique(org_id,number_text)` → 409 dan counter rollback (tidak ada nomor bolong).
  2. Alur penuh: `TestFullFlow` (draft → submit → reject (catatan tampil, notifikasi pembuat) → submit → approve → TTD ketua+bendahara via `/documents/{id}/sign` → `published` otomatis, PDF final = halaman asli + 1 lembar pengesahan, notifikasi `letter_out_published`); `TestVoidAndDeclinedKeepNumber` (void Ketua 200, Sekretaris 403 di `TestFullFlow`; TTD ditolak → hook declined → `void`, nomor tetap, nomor berikutnya tidak memakai ulang); edit/hapus/submit non-draft → 409 `INVALID_STATE`; `<script>`/`onclick`/`onerror` tersanitasi (`<p>Halo</p>`); placeholder tak dikenal di templat → 422.
  3. RBAC/isolasi: `TestListFiltersRBACAndIsolation` (bendahara baca saja, anggota 403, org lain 404 untuk semua operasi); `TestRoutesMatchSpec`/`TestRBACMatrix` hijau setelah `lettersout` dihapus dari `pendingTags` (`apps/api/internal/app/server/server_test.go`).
  4. `render_test.go::TestDefaultNumberExample` → `001/UM/AHK/XII/2026` (ORG = `short_name`; juga terbukti end-to-end di `TestApproveConcurrent50`).
  5. `make test` → semua paket Go ok (lettersout 104 dtk), Vitest 29 file / 170 tes lulus (termasuk `useLettersOut.test.tsx` 10 tes, `useLetterTemplates.test.tsx` 6 tes). `make check` → check-rules ok, 23 tugas valid, go vet + golangci-lint + eslint + tsc bersih. `make generate-check` → ok (diff nol). (`make verify` tanpa e2e = komponen-komponennya dijalankan satu per satu di atas; e2e baru ada di 14-qa.)
- Deviasi / keputusan konservatif yang diambil:
  - `scope_key` counter = `letters_out` / `letters_out:{KODE}` (mengikuti file tugas; README platform menulis `letter_out`).
  - `template_id` pada create: bila `body_html` kosong, isi disalin dari templat; bila tidak kosong, isi klien dipakai. `code` tetap wajib dari klien (`^[A-Z]{1,6}$`). Templat lain org / tak ada → 422.
  - Placeholder tak dikenal divalidasi (422) hanya untuk templat (sesuai spek); di surat dibiarkan literal. Bila isi surat tak memuat `{{nomor}}`, PDF menambah blok standar Nomor/Perihal/Kepada + tanggal agar nomor selalu tercetak.
  - Dokumen TTD dibuat atas nama pembuat surat (`created_by` surat; fallback ke yang menyetujui) agar pembuat menerima notifikasi dokumen. Penandatangan wajib 1–6 hanya divalidasi di submit/approve (draft boleh kosong).
  - Preview surat yang sudah bernomor memakai nomor aslinya + watermark DRAFT; surat belum bernomor memakai `[BELUM DIBERI NOMOR]`. Unduh PDF `void` mengembalikan PDF bernomor tanpa TTD.
  - Render PDF di `approve` dicoba ulang satu kali bila gagal (Chromium kadang gagal start saat beban tinggi; masih di dalam transaksi sehingga tidak ada nomor bolong). Blob `letter_pdf` yatim akibat rollback dihapus.
  - `TestApproveConcurrent50` memanggil `Service.Approve` langsung (bukan HTTP): kunci counter menyerialkan 50 render Chromium (~0,8 dtk/render) sehingga melebihi `middleware.Timeout(30s)` router bila lewat HTTP. Konsekuensi produksi: lonjakan > ~35 approve serentak dalam satu scope bisa kena timeout 30 dtk → 500 dan rollback penuh (aman, tanpa nomor bolong; klien cukup mengulang).
  - Notifikasi submit ke reviewer tidak dibuat (tidak diminta spek).
- Perubahan di luar Kepemilikan (file, alasan):
  - `packages/openapi/openapi.yaml` + hasil generate (`apps/api/internal/spec/openapi.yaml`, `apps/api/internal/modules/lettersout/api/api.gen.go`, `apps/web/src/lib/api-generated/model/listLettersOutParams.ts`): menambah query `code` pada `listLettersOut` (disebut di spek tugas, belum ada di kontrak).
  - `apps/api/internal/db/gen/lettersout.sql.go`: hasil sqlc dari `packages/db/queries/lettersout.sql` (milik tugas).
  - `apps/api/internal/app/server/server_test.go`: `lettersout` dihapus dari `pendingTags`.
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada.
