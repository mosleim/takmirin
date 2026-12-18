---
id: 08-ui
executor: claude-design
butuh: [08-be, 05-ui]
status: DONE
selesai: 2026-12-18
---
# 08-ui — DOKUMEN, TTD, AUDIT, VERIFIKASI — halaman web

**Eksekutor:** Claude Design (skill coding UI: menulis TSX nyata di repo, bukan artboard kanvas) · **Butuh:** 08-be, 05-ui (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `design/PROMPT.md` A5

## Cara kerja (single-shot, Claude Design)
Kamu mengerjakan **kode UI sungguhan** (React + TypeScript + Tailwind v4) di repo ini memakai skill coding UI-mu, bukan membuat artboard di kanvas. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol, termasuk bagian "Eksekutor Claude Design"), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Pakai komponen `components/ui/*` dan token dari tugas `05-ui`; jangan menduplikasi. Verifikasi visual wajib lewat render nyata (`make shot`) pada 360 px dan 1280 px, terang dan gelap. Jangan bertanya balik: ambil keputusan paling sederhana yang konsisten dengan token dan catat di "Laporan akhir". Selesai hanya bila semua kriteria lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/src/routes/dokumen/**` (termasuk `/audit`, `/verifikasi/:code`), `apps/web/src/components/dokumen/**`, `apps/web/src/components/more/ProfileSignaturePanel.tsx` (mengganti stub 05).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

> Backend, kontrak API, dan hook (`src/hooks/*`) fitur ini sudah selesai di tugas `08-be`. Pakai apa adanya; jangan menulis ulang atau menambah hook baru kecuali mutlak perlu (catat di Laporan akhir). Komponen dasar dari `05-ui` dipakai, bukan diduplikasi.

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

## Web
- `/dokumen`: tab (URL) `Semua | Perlu TTD saya | Selesai`; kartu dengan judul, kategori, badge status, kemajuan "2/3 TTD"; pencarian & filter; FAB unggah.
- `/dokumen/baru`: unggah (kamera/berkas), judul, kategori; langkah "Atur penandatangan" (pilih dari kandidat, urutkan dengan tombol naik/turun — bukan drag di mobile; tampilkan peringatan bahwa setelah mulai TTD dokumen terkunci), tombol "Mulai proses TTD" dengan `ConfirmDialog`.
- `/dokumen/:id`: pratinjau PDF (`<iframe>`/`object` di desktop, tombol "Buka PDF" di mobile), garis waktu penandatangan, tombol **Tanda tangani** / **Tolak** (sheet alasan) hanya untuk penandatangan giliran sekarang; unduh asli / unduh yang sudah ditandatangani; status kunci.
- **Panel tanda tangan di `/profil`** (`ProfileSignaturePanel`): kanvas tanda tangan (Pointer Events, mendukung sentuh, tombol hapus/ulang, ekspor PNG transparan), atau unggah gambar; pratinjau tanda tangan saat ini.
- `/verifikasi/:code` (publik, tanpa login, layout minimal): hasil verifikasi (ikon sah/tidak sah, judul, daftar penandatangan, hash) + "Cek keaslian berkas": pilih PDF lokal → hitung SHA-256 di browser (`crypto.subtle.digest`) → bandingkan dengan `original_sha256`/`signed_sha256`; tidak ada unggah ke server.
- `/audit` (permission `audit:read`): daftar log dengan filter di URL (jenis entitas, aksi, rentang tanggal), kartu ringkas di mobile, detail `changes` dalam sheet.

## Kriteria penerimaan
1. `make test-web`: panel TTD (kanvas menghasilkan PNG transparan), alur penandatanganan dua sisi (MSW), halaman verifikasi (sah/tidak sah), hash lokal memakai `lib/sha256.ts`.
2. Dengan stack hidup, `make shot` (ID=08-ui): `/dokumen`, `/dokumen/baru`, `/dokumen/:id`, `/profil` (panel TTD), `/audit`, dan `/verifikasi/{code}` (publik; pakai kode dari Laporan akhir `08-be`, atau hasilkan satu dokumen bertanda tangan 2 orang lewat API) di 360×640 tanpa overflow; urutan penandatangan diubah dengan tombol naik/turun (tanpa drag) dan `ConfirmDialog` kunci dokumen muncul.

### Kriteria UI umum (berlaku untuk semua tugas `-ui`)
- U1. `make check`, `make lint`, `make test-web` hijau; `make verify` (tanpa e2e) hijau.
- U2. Tidak ada scroll horizontal pada 360×640 di setiap halaman milik tugas ini (`document.documentElement.scrollWidth <= innerWidth`), dibuktikan skrip `make shot` yang juga menyimpan tangkapan layar terang+gelap pada 360 dan 1280 px ke `design/screens/<id-tugas>/`.
- U3. Aksi utama setiap form/halaman ada di `StickyActionBar` bawah; tap target ≥ 44 px; input `text-base`; label terhubung ke input; fokus terlihat.
- U4. Setiap halaman daftar/detail menampilkan empat keadaan dengan benar: memuat (skeleton), kosong, galat (`ErrorState` + coba lagi), terisi.
- U5. Tidak ada warna/ukuran literal di luar token (`styles/theme.css`); tanpa `fetch`/axios, tanpa store global/context bisnis; halaman hanya memakai hook dari `src/hooks/*` (bukan `@/lib/api-generated` langsung).
- U6. Semua teks UI berbahasa Indonesia; tidak ada teks placeholder/lorem.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
  - K1 `make test-web` → 45 file / 283 tes hijau; `routes/dokumen/dokumen.test.tsx` mencakup kanvas TTD (PNG transparan, tanpa fillRect), panel profil (unggah PNG), alur sign/tolak dua sisi (giliran vs bukan giliran, tanpa tanda tangan), unggah + urut naik/turun + ConfirmDialog kunci, verifikasi sah/tidak sah/404, hash lokal via `lib/sha256.ts`, audit (filter URL + sheet detail), guard 403.
  - K2 `make shot ID=08-ui` (360x640 & 1280x800, terang/gelap) untuk /dokumen, /dokumen/baru, /dokumen/:id (draf, menunggu TTD, selesai, ditolak), /profil, /audit, /verifikasi/{kode} (+ kode tak dikenal) → tanpa OVERFLOW; PNG di `design/screens/08-ui/` sudah dilihat. Alur nyata Playwright (skrip sekali pakai, sudah dihapus; mobile 360 dengan kanvas): ketua & bendahara menggambar TTD di /profil, unggah PDF, atur penandatangan (naik/turun), dialog kunci, TTD berjenjang oleh dua akun bergiliran sampai status Ditandatangani, tolak dengan alasan, audit + detail, verifikasi publik tanpa sesi + cek hash berkas cocok/tidak cocok; 0 galat konsol. Tangkapan `flow-*.png`.
  - U1 `make check` (rules + tasks + lint + typecheck), `make test-web`, `make build` → hijau.
- Deviasi / keputusan konservatif yang diambil:
  - Kontrak `VerifyResult` tidak memuat `original_sha256` (hanya `signed_sha256`); cek berkas lokal membandingkan dengan `signed_sha256`.
  - Pratinjau PDF: `<iframe>` di md+, tombol "Buka PDF" di mobile; tidak ada pratinjau untuk non-PDF (hanya unduh). Chromium headless tidak merender PDF di iframe (kosong di tangkapan desktop).
  - "FAB unggah" diwujudkan sebagai tombol di StickyActionBar (aturan U3).
  - Panel TTD di /profil: tombol Hapus/Simpan ada di dalam kartu (halaman profil sudah memiliki bilah lengket untuk form nama).
  - Cek hash lokal butuh `crypto.subtle` (konteks aman: HTTPS/localhost); di konteks tak aman tampil pesan agar memakai https.
  - Guard rute: /dokumen & /dokumen/:id `documents:read`, /dokumen/baru `documents:write`, /audit `audit:read`.
  - Warna: kertas tanda tangan selalu putih (`bg-white`, tinta `neutral-900`) agar PNG transparan terbaca di mode gelap; semua dari token.
- Perubahan di luar Kepemilikan (file, alasan): `design/screens/08-ui/*` (bukti visual, sesuai protokol). Tidak ada hook/kontrak yang diubah.
- Yang gagal / belum selesai (wajib bila PARTIAL): -
