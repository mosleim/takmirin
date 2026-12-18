---
id: 07-ui
executor: claude-design
butuh: [07-be, 05-ui]
status: DONE
selesai: 2026-12-18
---
# 07-ui — SURAT MASUK & DISPOSISI — halaman web

**Eksekutor:** Claude Design (skill coding UI: menulis TSX nyata di repo, bukan artboard kanvas) · **Butuh:** 07-be, 05-ui (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `design/PROMPT.md` A5

## Cara kerja (single-shot, Claude Design)
Kamu mengerjakan **kode UI sungguhan** (React + TypeScript + Tailwind v4) di repo ini memakai skill coding UI-mu, bukan membuat artboard di kanvas. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol, termasuk bagian "Eksekutor Claude Design"), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Pakai komponen `components/ui/*` dan token dari tugas `05-ui`; jangan menduplikasi. Verifikasi visual wajib lewat render nyata (`make shot`) pada 360 px dan 1280 px, terang dan gelap. Jangan bertanya balik: ambil keputusan paling sederhana yang konsisten dengan token dan catat di "Laporan akhir". Selesai hanya bila semua kriteria lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/src/routes/surat-masuk/**` (termasuk halaman pembungkus `/surat`), `apps/web/src/components/surat-masuk/**`, `apps/web/src/components/surat/SuratTabs.tsx` (**dibuat di sini**, daftar tab statis `masuk`, `keluar`; `09-ui` menambahkan isi tab Keluar).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

> Backend, kontrak API, dan hook (`src/hooks/*`) fitur ini sudah selesai di tugas `07-be`. Pakai apa adanya; jangan menulis ulang atau menambah hook baru kecuali mutlak perlu (catat di Laporan akhir). Komponen dasar dari `05-ui` dipakai, bukan diduplikasi.

## Web
- `/surat/masuk`: daftar (kartu: agenda, pengirim, perihal, tanggal terima, badge status & jumlah disposisi), pencarian + filter chips (status, kategori) + rentang tanggal di `BottomSheet`, pagination; FAB tambah. Bagian atas: kartu "Disposisi untuk saya" (jumlah pending) → tautan `?tab=disposisi` yang menampilkan `listMyDispositions`.
- Form tambah/ubah (1 kolom, sticky simpan): no surat pengirim, pengirim, perihal, tgl surat, tgl diterima, kategori, ringkasan; unggah lampiran multi-file **dengan kamera** (`capture="environment"`) agar foto surat fisik bisa langsung diunggah; pratinjau gambar/pdf.
- `/surat/masuk/:id`: detail, lampiran (unduh/pratinjau), garis waktu disposisi, tombol "Disposisikan" (sheet: pilih penerima dari user aktif via pencarian, instruksi, prioritas, tenggat) bagi `letters_in:dispose`, ubah status, hapus. Penerima disposisi melihat tombol "Tandai dibaca"/"Selesai" + catatan.
- `routes.tsx`: guard `letters_in:read`; role tanpa izin tidak melihat menu Surat Masuk (navConfig dari 05 sudah memfilter; pastikan item Surat tampil bila punya `letters_in:read` **atau** `letters_out:read`).

## Kriteria penerimaan
1. `make test-web`: daftar & filter tersimpan di URL, form + unggah (MSW), alur disposisi dari sisi pengelola dan penerima, `SuratTabs` menampilkan tab sesuai izin.
2. Dengan stack hidup, `make shot` (ID=07-ui) `/surat/masuk`, `/surat/masuk/:id`, form tambah: tanpa overflow di 360×640; form dapat diselesaikan hanya dengan area bawah layar (tombol Simpan di sticky bar); unggah foto lampiran bekerja (`capture="environment"`).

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
- Bukti (perintah -> ringkasan hasil; satu baris per kriteria penerimaan):
  1. `make test-web` -> 44 file / 261 tes lulus; `surat-masuk.test.tsx` (17 tes): daftar + filter status/kategori/rentang tanggal tersimpan di URL dan terkirim ke API, kartu 360 px vs tabel 1024 px, kosong/galat, form (validasi, `capture="environment"`, unggah multi-berkas multipart ber-boundary, penolakan tipe), disposisi pengelola (cari penerima, instruksi, prioritas), ubah status satu langkah, penerima "Tandai dibaca" + catatan tanpa tombol pengelola, `SuratTabs` sesuai izin, guard anggota/bendahara -> /403.
  2. `make shot ID=07-ui` (admin/ketua/bendahara/anggota; 360x640 dan 1280x800, terang+gelap) untuk `/surat/masuk`, `/surat/masuk/baru`, `/surat/masuk/:id`, `/surat/masuk/:id/ubah`, `?tab=disposisi` -> tanpa baris OVERFLOW; PNG dilihat dan diperbaiki (bar bawah dijadikan satu baris, nama lampiran tidak terpotong, form desktop dibatasi lebar). Skrip Playwright sekali pakai (dihapus) di 360x640: catat surat + foto (`capture=environment`) + PDF -> detail menampilkan 2 lampiran; sekretaris disposisikan ke ketua; ubah status; ketua "Tandai dibaca" + catatan lalu CTA berubah "Tandai selesai"; tombol Simpan berukuran 328x52 dan di dalam viewport (sticky bar); tanpa error konsol (hanya peringatan `HydrateFallback` bawaan router yang sudah ada sebelum tugas ini). Tangkapan alur: `design/screens/07-ui/flow-*.png`.
  3. U1: `make check` hijau (check-rules, tasks-check, lint: go vet, golangci-lint, eslint, tsc); `make build` hijau.
- Deviasi / keputusan konservatif yang diambil:
  - Form tambah/ubah berupa halaman penuh `/surat/masuk/baru` dan `/surat/masuk/:id/ubah` (bukan sheet) agar kamera + lampiran + 7 kolom nyaman di 360 px dan dapat di-`make shot`; rute ini tidak ada di peta OVERVIEW §4 (sejajar dengan `/surat/keluar/baru`). `/surat` kini mengalihkan ke tab pertama yang boleh dilihat (masuk, lalu keluar, lalu /403).
  - Kartu daftar tidak menampilkan jumlah disposisi karena `LetterIn` tidak memuatnya (menghindari N+1); kartu menampilkan status, kategori, dan jumlah lampiran. Jumlah disposisi tampil di detail.
  - Pemilih penerima memakai `useSignerCandidates` (satu-satunya pencarian pengguna yang boleh dipakai sekretaris/ketua; `listUsers` hanya `users:manage`), jadi penerima terbatas pada peran pengurus (ketua, sekretaris, bendahara, admin); anggota biasa tidak dapat dipilih dan memang tidak punya `letters_in:read` untuk membuka surat. Anggota diarahkan ke /403 pada `/surat/masuk` sesuai guard `letters_in:read`.
  - Pemegang `letters_in:dispose` tidak punya UI ubah status disposisi orang lain (hanya penerima yang menandai dibaca/selesai); kontrak mengizinkannya tetapi spek UI tidak memintanya.
  - Pada ubah (PATCH) kolom opsional kosong dikirim string kosong karena `null` berarti "tidak diubah" (kontrak 07-be).
  - `AttachmentPicker` dibuat khusus di `components/surat-masuk` (multi-berkas + tombol kamera) karena `FileDropzone` hanya satu berkas dan mengubahnya berada di luar Kepemilikan.
  - Dev: penerima disposisi hanya memakai catatan opsional; unggahan lampiran dilakukan berurutan setelah surat tersimpan, kegagalan sebagian ditoast dan lampiran dapat ditambah dari halaman ubah.
- Perubahan di luar Kepemilikan (file, alasan): `apps/web/src/lib/api-mutator.ts` — bug nyata: kode Orval menyetel header `Content-Type: multipart/form-data` tanpa boundary sehingga setiap unggahan berkas ditolak 422 oleh backend; kini header dihapus untuk body `FormData` agar browser menambahkan boundary (juga memperbaiki unggah foto anggota 06-ui). `design/screens/07-ui/**` bukti visual.
- Yang gagal / belum selesai (wajib bila PARTIAL): -
