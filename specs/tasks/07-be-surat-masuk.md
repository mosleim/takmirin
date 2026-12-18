---
id: 07-be
executor: sonnet
butuh: [04, 05-core]
status: TODO
selesai:
---
# 07-be — SURAT MASUK & DISPOSISI — backend + hooks

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 04, 05-core (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `apps/api/internal/platform/README.md`, tugas 03 (letters_in, letter_in_attachments, dispositions), tugas 02 (tag `lettersin`)

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Backend: `apps/api/internal/modules/lettersin/**` (kecuali `api/api.gen.go`), `packages/db/queries/lettersin.sql`.
Web (non-visual): `apps/web/src/hooks/{useLettersIn,useDispositions}.ts` (+ tes).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Backend
- **Nomor agenda otomatis**: `SM-{TAHUN}-{NOMOR:4}` memakai `seq.Next(scope_key='letters_in', period_key=tahun)` di dalam transaksi pembuatan surat.
- `createLetterIn/updateLetterIn/deleteLetterIn` (soft delete; tolak bila ada disposisi `pending|dibaca` → 409), `listLettersIn` (`q` trigram pada `subject, sender, letter_number, agenda_no`; filter `status, category, from, to`; sort allowlist `received_date`, `-received_date`, `agenda_no`).
- Lampiran: `addLetterInAttachment` (multipart `file`; pdf/jpg/png ≤ 10 MB, maks 10 per surat) memakai `files.Service` (purpose `letter_attachment`) + baris `letter_in_attachments`; `removeLetterInAttachment`. Detail surat mengembalikan lampiran dengan `url` unduh.
- `setLetterInStatus`: transisi yang diizinkan `baru→diproses→didisposisi→selesai→arsip` (boleh mundur satu langkah oleh `letters_in:write` kecuali dari `arsip`); lainnya 409 `INVALID_STATE`.
- **Disposisi**: `createDisposition` (`to_user_id` harus user aktif di org yang sama, `instruction` wajib, `priority`, `due_date?`) → status surat otomatis `didisposisi`, buat notifikasi in-app ke penerima lewat `notify.Create` (judul "Disposisi baru", `link=/surat/masuk/{id}`), audit. `updateDispositionStatus`: penerima boleh `pending→dibaca→selesai` (dan menulis `note`), pemegang `letters_in:dispose` boleh membatalkan/mengubah; bila semua disposisi surat `selesai` → status surat otomatis `selesai`. `listMyDispositions` (filter `status`) berisi ringkasan surat. Pembuat disposisi menerima notifikasi saat selesai.
- Semua query ber-`org_id`; semua tulis → `audit.Record`.

## Hooks web (bagian non-visual dari fitur ini; milik tugas ini, bukan tugas `-ui`)
- Hooks: `useLettersInList(params)`, `useLetterIn(id)`, `useCreateLetterIn()`, `useUpdateLetterIn()`, `useDeleteLetterIn()`, `useAddLetterInAttachment()`, `useRemoveLetterInAttachment()`, `useSetLetterInStatus()`, `useDispositions(letterId)`, `useCreateDisposition()`, `useUpdateDispositionStatus()`, `useMyDispositions(params)`.

Aturan hook: tiap hook membungkus hook Orval dari `@/lib/api-generated` (hanya `src/hooks/*` yang boleh mengimpornya), menambah invalidasi kunci query terkait, toast sukses/gagal (`ApiError.detail`) bila mutasi, dan penamaan domain. Tanpa context/store global. Setiap hook punya tes Vitest + MSW (handler dari tipe Orval): kunci query, invalidasi setelah mutasi, penerjemahan parameter, jalur galat. Tugas `-ui` memakai hook ini apa adanya.

## Kriteria penerimaan
1. `make test-api`: RBAC per role (bendahara read-only, anggota 403); nomor agenda berurutan per tahun, uji konkurensi 30 pembuatan paralel → unik & kontigu; transisi status valid/invalid; disposisi memicu notifikasi + perubahan status otomatis; penghapusan terlarang → 409; lampiran: mime palsu ditolak, batas 10 file, file org lain tidak bisa dilampirkan; isolasi org.
2. `make test-web`: tes hook (MSW) sesuai bagian "Hooks web".
3. `make verify` (tanpa e2e) hijau; `TestRoutesMatchSpec` tidak lagi mengecualikan `lettersin`.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: <!-- DONE | PARTIAL; samakan dengan front-matter -->
- Tanggal:
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
- Deviasi / keputusan konservatif yang diambil:
- Perubahan di luar Kepemilikan (file, alasan):
- Yang gagal / belum selesai (wajib bila PARTIAL):
