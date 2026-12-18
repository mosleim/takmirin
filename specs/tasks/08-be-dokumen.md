---
id: 08-be
executor: sonnet
butuh: [04, 05-core]
status: TODO
selesai:
---
# 08-be — DOKUMEN, TTD BERJENJANG, AUDIT, VERIFIKASI — backend + hooks

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 04, 05-core (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `apps/api/internal/platform/README.md`, tugas 03 (documents, document_signatures, audit_logs), tugas 02 (tag `documents`, `audit`). **Dipakai oleh:** `09-be`, `12-be`

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Backend: `apps/api/internal/modules/{documents,audit}/**` (kecuali `api/api.gen.go`), `packages/db/queries/{documents,audit}.sql`, bagian "Dependensi modul yang diizinkan" di `apps/api/internal/platform/README.md`.
Web (non-visual): `apps/web/src/hooks/{useDocuments,useSignature,useAuditLogs,useVerifyDocument}.ts` (+ tes), `apps/web/src/lib/sha256.ts` (hash berkas di browser via `crypto.subtle`).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Konsep (FINAL)
- Dokumen yang akan ditandatangani **harus PDF**. Dokumen non-PDF boleh diunggah sebagai arsip (kategori apa pun) tetapi tidak bisa memulai proses TTD (409).
- **Status**: `draft` (bisa ganti penandatangan/hapus) → `signing` (dikunci) → `signed` | `declined`.
- **Kunci**: `startDocumentSigning` mengisi `locked_at`; sejak itu file asli & judul tidak dapat diubah, dokumen tidak dapat dihapus (trigger DB dari 03 + pengecekan service → 409 `DOCUMENT_LOCKED`).
- **Berjenjang**: `document_signatures` dibuat per penandatangan dengan `step_order` 1..n. Hanya penandatangan dengan `step_order` terkecil berstatus `pending` yang boleh `sign`/`decline`; lainnya 409 `INVALID_STATE`.
- **TTD visual**: penandatangan harus sudah mengunggah gambar tanda tangan (`PUT /users/me/signature`, PNG transparan ≤ 300 KB, di-resize lebar maks 600 px). Tanpa itu `signDocument` → 409 `INVALID_STATE` dengan `detail` yang jelas.
- **Lembar Pengesahan**: saat penandatangan terakhir menandatangani, dalam **satu transaksi** layanan: (1) render halaman HTML→PDF berisi judul, `verify_code`, SHA-256 dokumen asli, tabel penandatangan (urut, nama, jabatan/role, gambar TTD, waktu dalam zona org, IP tidak ditampilkan), QR ke `{PUBLIC_BASE_URL}/verifikasi/{code}`, catatan "Dokumen ini ditandatangani secara elektronik"; (2) `pdf.Merge(asli, lembar)` → file `document_signed`; (3) hitung `signed_sha256`; (4) set `status=signed`, `completed_at`, `signed_file_id`; (5) panggil semua **completion hook** terdaftar; (6) notifikasi ke pembuat dokumen. Kegagalan render → rollback seluruhnya (tanda tangan terakhir tidak tercatat).
- Setiap `sign` mencatat `signed_at`, `doc_sha256` (hash file asli saat itu — harus sama dengan `file_sha256`, jika beda 409 `DOCUMENT_LOCKED` & audit), `signature_file_id` (gambar yang dipakai saat itu), ip, user-agent, audit `sign`.
- `declineDocument` (`{reason}` wajib): status `declined`, dokumen tetap terkunci; notifikasi ke pembuat; hook `OnDeclined`.
- **Verifikasi publik** `GET /public/verify/{code}` → `{valid, title, status, completed_at, signers:[{order,name,role,signed_at}], original_sha256, signed_sha256}`; `valid` = status `signed` **dan** hash file tersimpan di storage cocok dengan hash tercatat (dihitung ulang saat request). Kode tak dikenal → 404. Tanpa data pribadi lain. Rate limit longgar (60/menit/IP).

### API Go untuk modul lain (WAJIB, dipakai 09)
Di `internal/modules/documents/service_api.go` ekspor:
```go
type Service interface {
    CreateForLetterOut(ctx, tx pgx.Tx, in CreateForLetterOutInput) (Document, error) // membuat dokumen kind=letter_out dari file PDF yang sudah ada, signer_ids berurutan, langsung status signing + locked
    Cancel(ctx, tx pgx.Tx, docID uuid.UUID, reason string) error                       // dipakai void: status declined + alasan; TIDAK memanggil hook
}
func RegisterCompletionHook(h func(ctx context.Context, tx pgx.Tx, doc Document) error)
func RegisterDeclinedHook(h func(ctx context.Context, tx pgx.Tx, doc Document) error)
```
Modul lain hanya boleh mengimpor paket ini untuk `Service` & hook (pengecualian aturan "tidak saling impor"; catat di `platform/README.md` bagian "Dependensi modul yang diizinkan").

## Backend
- `listDocuments` (`scope=all|awaiting_my_signature|signed`, `q`, `category`, `status`), `createDocument` (multipart; PDF/DOCX/XLSX/JPG/PNG ≤ 20 MB; hitung SHA-256), `getDocument` (+ penandatangan & status tiap langkah), `deleteDocument` (hanya `draft` & tidak berkunci), `setDocumentSigners` (hanya `draft`; 1–6 penandatangan unik, semua user aktif dengan `documents:sign`), `startDocumentSigning` (butuh ≥ 1 penandatangan, PDF; kunci; notifikasi ke penandatangan pertama), `sign`, `decline`, `downloadDocumentFile`, `downloadSignedDocumentFile` (404 bila belum signed), `listDocumentSignatures`, `listSignerCandidates` (user aktif ber-`documents:sign`: id, nama, role), `uploadMySignature`/`getMySignature` (menyimpan `users.signature_file_id`; `purpose=signature`; hanya pemilik).
- `audit` modul: `listAuditLogs` (filter `entity_type, entity_id, actor_user_id, action, from, to`, urut `-created_at`, pagination). Hanya baca.
- Notifikasi pada: mulai TTD (ke penandatangan berikutnya), selesai (ke pembuat), ditolak (ke pembuat). `link=/dokumen/{id}`.

## Hooks web (bagian non-visual dari fitur ini; milik tugas ini, bukan tugas `-ui`)
- Hooks: `useDocumentsList`, `useDocument`, `useCreateDocument`, `useDeleteDocument`, `useSetDocumentSigners`, `useStartDocumentSigning`, `useSignDocument`, `useDeclineDocument`, `useSignerCandidates`, `useMySignature`, `useUploadMySignature`, `useAuditLogs`, `useVerifyDocument`.

Aturan hook: tiap hook membungkus hook Orval dari `@/lib/api-generated` (hanya `src/hooks/*` yang boleh mengimpornya), menambah invalidasi kunci query terkait, toast sukses/gagal (`ApiError.detail`) bila mutasi, dan penamaan domain. Tanpa context/store global. Setiap hook punya tes Vitest + MSW (handler dari tipe Orval): kunci query, invalidasi setelah mutasi, penerjemahan parameter, jalur galat. Tugas `-ui` memakai hook ini apa adanya.

## Kriteria penerimaan
1. `make test-api`: alur penuh 3 penandatangan berurutan (A→B→C): penandatangan di luar giliran → 409; setelah C: `signed`, `signed_file_id` terisi, PDF hasil memiliki halaman = asli + 1, hash cocok; mengubah/menghapus dokumen berkunci → 409 `DOCUMENT_LOCKED` (dan trigger DB menolak update langsung via SQL); tanpa gambar TTD → 409; decline menghentikan alur; non-PDF tidak bisa mulai TTD; verifikasi publik `valid=true`, lalu setelah file di storage dirusak (test menimpa blob) → `valid=false`; kode ngawur → 404; RBAC per role; isolasi org; completion hook terpanggil dalam transaksi yang sama (test hook yang melempar error → seluruh `sign` terakhir rollback).
2. `make test-web`: tes hook (MSW) dan `sha256.ts` (polyfill `crypto.subtle` di test).
3. `make verify` (tanpa e2e) hijau; `TestRoutesMatchSpec` tidak lagi mengecualikan `documents` dan `audit`.
4. `platform/README.md` diperbarui dengan bagian "Dependensi modul yang diizinkan" dan contoh pemakaian hook.
5. Verifikasi manual terdokumentasi (curl/skrip): hasilkan satu PDF bertanda tangan 2 orang dan catat `verify_code` di Laporan akhir untuk dipakai `08-ui`.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: <!-- DONE | PARTIAL; samakan dengan front-matter -->
- Tanggal:
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
- Deviasi / keputusan konservatif yang diambil:
- Perubahan di luar Kepemilikan (file, alasan):
- Yang gagal / belum selesai (wajib bila PARTIAL):
