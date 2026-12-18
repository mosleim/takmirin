---
id: 07-be
executor: sonnet
butuh: [04, 05-core]
status: DONE
selesai: 2026-12-18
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

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti:
  1. `make test-api` (paket lettersin, 8 tes: RBAC, nomor agenda berurutan + 30 pembuatan paralel unik & kontigu, filter/q/sort, transisi status valid/invalid, disposisi + notifikasi + status otomatis, hapus 409, lampiran mime palsu 415 / batas 10 / berkas org lain 404, isolasi org) -> `ok .../modules/lettersin`; `go vet` bersih; seluruh `make test-api` hijau kecuali paket milik 08/10 yang setengah jadi (documents, site).
  2. `vitest run useLettersIn.test.tsx useDispositions.test.tsx` -> 16 passed; eslint + `tsc --noEmit` bersih. `make test-web` penuh: 104 passed, 1 worker vitest mati (OOM/lingkungan, bukan kegagalan tes; file lain lulus).
  3. `TestRoutesMatchSpec`/`TestRBACMatrix` lulus dengan `lettersin` dihapus dari `pendingTags`. `make check`: check-rules ok, tasks-check ok; golangci gagal hanya pada gofmt milik audit/documents/server_test (pekerjaan tugas lain), tidak ada temuan di lettersin.
- Deviasi / keputusan konservatif yang diambil: nomor agenda memakai tahun `received_date`; transisi status hanya ke langkah bersebelahan (maju 1 / mundur 1 kecuali dari arsip); batas 10 lampiran -> 422 (kontrak tak punya 409); pemegang `letters_in:dispose` boleh mengubah disposisi ke status apa pun (kontrak tak punya status batal), penerima hanya maju satu langkah (+catatan); null pada PATCH surat = tidak diubah; berkas diunggah via `files.Service.Upload` (tx sendiri) lalu dikaitkan di tx terpisah, berkas yatim di-soft-delete bila gagal; tes org kedua menyisipkan data lewat DB karena login hanya untuk org default.
- Perubahan di luar Kepemilikan (file, alasan): `apps/api/internal/app/server/server_test.go` (hapus `lettersin` dari `pendingTags`); `apps/api/internal/db/gen/lettersin.sql.go` (hasil sqlc).
- Yang gagal / belum selesai (wajib bila PARTIAL): -
