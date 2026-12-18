---
id: 12-ui
executor: claude-design
butuh: [12-be, 10-ui, 11-ui]
status: DONE
selesai: 2026-12-18
---
# 12-ui — MASJID: KAS, DONATUR, DONASI, LAPORAN — halaman web

**Eksekutor:** Claude Design (skill coding UI: menulis TSX nyata di repo, bukan artboard kanvas) · **Butuh:** 12-be, 10-ui, 11-ui (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md` (§7), `design/PROMPT.md` A5 (kas: Rupiah, +/−, "Hamba Allah")

## Cara kerja (single-shot, Claude Design)
Kamu mengerjakan **kode UI sungguhan** (React + TypeScript + Tailwind v4) di repo ini memakai skill coding UI-mu, bukan membuat artboard di kanvas. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol, termasuk bagian "Eksekutor Claude Design"), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Pakai komponen `components/ui/*` dan token dari tugas `05-ui`; jangan menduplikasi. Verifikasi visual wajib lewat render nyata (`make shot`) pada 360 px dan 1280 px, terang dan gelap. Jangan bertanya balik: ambil keputusan paling sederhana yang konsisten dengan token dan catat di "Laporan akhir". Selesai hanya bila semua kriteria lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/src/routes/{kas,donatur}/**` (termasuk `kas/public/**` sebagai `publicRoutes` path `laporan-kas`), `apps/web/src/components/{kas,donatur}/**`.

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

> Backend, kontrak API, dan hook (`src/hooks/*`) fitur ini sudah selesai di tugas `12-be`. Pakai apa adanya; jangan menulis ulang atau menambah hook baru kecuali mutlak perlu (catat di Laporan akhir). Komponen dasar dari `05-ui` dipakai, bukan diduplikasi.

## Web
- **Kas** `/kas`: kartu ringkasan sticky di atas (saldo besar, masuk/keluar bulan ini), daftar transaksi per hari (kartu: ikon masuk/keluar, kategori, deskripsi, jumlah berwarna, **saldo setelahnya**), filter (bulan di URL, tipe, kategori, `q`), tombol cepat **"+ Pemasukan"** dan **"− Pengeluaran"** di sticky bar bawah → sheet input (MoneyInput besar, kategori chips, tanggal default hari ini, deskripsi, foto nota via kamera) agar bisa dioperasikan satu tangan. Transaksi dari donasi diberi lencana "Donasi" tanpa tombol ubah/hapus.
- `/kas/laporan`: pilih jenis (Harian/Bulanan/Ramadan) + tanggal/bulan/tahun (URL), pratinjau ringkasan & tabel di layar, tombol **Unduh PDF** (`downloadCashReportPdf` sebagai blob → unduh/bagikan; di mobile gunakan `navigator.share` bila mendukung berkas).
- **Donatur** `/donatur`: daftar donatur (kartu: nama, total donasi, badge "Hamba Allah"), detail donatur dengan riwayat; form donatur.
- `/donasi`: tab `Semua | Menunggu konfirmasi | Rutin`; "Catat donasi" (pilih donatur atau ketik nama, jumlah, metode, tujuan, tanggal, toggle "Sembunyikan nama (Hamba Allah)"), aksi **Konfirmasi** pada pending, **Unduh kwitansi**, **Bagikan kwitansi** (`navigator.share`), batal/hapus; tab Rutin: daftar rencana + form (frekuensi, hari, mulai/selesai) + saklar aktif.
- Publik `/p/:orgSlug/laporan-kas`: kartu saldo, ringkasan bulan (pilih bulan), diagram batang sederhana per kategori (SVG/CSS tanpa library berat), daftar transaksi. Hanya tersedia bila setting publik ON (selain itu halaman "Tidak tersedia").
- Semua route: `requireModule('masjid')` + permission. Item menu Kas/Donatur muncul di Lainnya & Sidebar sesuai izin.

## Kriteria penerimaan
1. `make test-web`: input transaksi cepat (MoneyInput, format ribuan), daftar dengan saldo, filter di URL, alur konfirmasi donasi, masking pada UI (data dari server), halaman laporan & unduh blob, halaman publik (termasuk keadaan "Tidak tersedia").
2. Dengan stack hidup, `make shot` (ID=12-ui): `/kas`, `/kas/laporan`, `/donatur`, `/donasi`, `/p/al-hikmah/laporan-kas` di 360×640 tanpa overflow; dua tombol input kas ("+ Pemasukan", "− Pengeluaran") terjangkau di sticky bar bawah; pemasukan/pengeluaran dibedakan tanda +/− dan bukan hanya warna.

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
- Bukti:
  - K1 `make test-web` -> 50 file / 353 tes hijau; `src/routes/kas/kas.test.tsx` (12 tes): format Rupiah, daftar + saldo berjalan + lencana Donasi tanpa ubah, filter di URL, MoneyInput 1.250.000 -> 1250000, role tanpa izin tulis, laporan + unduh blob, Ramadan 404, konfirmasi donasi + kwitansi, tab Rutin di URL, publik (saldo, tanpa nama) dan "Tidak tersedia".
  - K2 `make shot ID=12-ui` (bendahara; /kas, /kas/laporan[?period=daily], /donatur, /donasi[?tab=menunggu|rutin], /p/al-hikmah/laporan-kas) 360x640 dan 1280x800 terang/gelap: 0 OVERFLOW; PNG diperiksa; tambahan peran ketua/anggota di `design/screens/12-ui-ketua`, `12-ui-anggota`; tangkapan alur `flow-*.png`. "+ Pemasukan"/"- Pengeluaran" di sticky bar bawah, nominal bertanda +/- (bukan hanya warna).
  - Alur nyata Playwright (skrip sekali pakai, sudah dihapus): catat pemasukan/pengeluaran, donasi donatur + anonim, kwitansi KW-00xx diunduh, konfirmasi donasi, donasi rutin dibuat, laporan bulanan + PDF diunduh, tab Ramadan/Harian, halaman publik tanpa sesi tanpa nama donatur; konsol error: 0.
  - U1 `make check` exit 0 (lint + typecheck + aturan); `make build` sukses.
- Deviasi / keputusan konservatif yang diambil:
  - Format Rupiah memakai `formatRupiah` bawaan (tanpa spasi) dibungkus `components/kas/money.ts` menjadi "Rp 1.250.000" (spasi tak-terputus) agar konsisten di semua halaman 12-ui; `lib/format.ts` tidak diubah.
  - Matriks RBAC: `ketua` tidak punya `kas:write`/`donors:write`, jadi hanya melihat (tombol tulis disembunyikan lewat `useCan`); tulis hanya bendahara/super_admin.
  - Total donasi per donatur dihitung klien dari donasi diterima hanya bila seluruhnya muat 100 baris (API tak punya agregat); selain itu diganti "-" agar tak keliru.
  - API donasi tidak mendukung sort menurun; memakai urutan bawaan server.
  - Rute tambahan `/donatur/:id` (detail + riwayat). Hapus donatur/donasi/rencana/transaksi lewat sheet + ConfirmDialog.
  - Data dev: seed tidak menerapkan setting org (publik kas OFF, Ramadan kosong) pada reset ini; dipatch via API admin untuk bukti visual (bukan perubahan kode).
- Perubahan di luar Kepemilikan (file, alasan):
  - `apps/web/src/hooks/useDonations.ts`: `useDownloadDonationReceipt` menerima `mode: 'download'` opsional (paksa unduh; bawaan tetap bagikan-bila-didukung) untuk tombol "Unduh kwitansi" terpisah dari "Bagikan".
  - `apps/web/src/hooks/useCashAttachment.ts` (baru): hook unggah foto nota (`purpose: cash_attachment`) karena belum ada hook-nya.
  - `design/screens/12-ui*`: bukti visual.
- Yang gagal / belum selesai: tidak ada.
