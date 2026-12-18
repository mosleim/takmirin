---
id: 13-ui
executor: claude-design
butuh: [13-be, 05-ui]
status: DONE
selesai: 2026-12-18
---
# 13-ui — BERANDA (dashboard) — halaman web

**Eksekutor:** Claude Design (skill coding UI: menulis TSX nyata di repo, bukan artboard kanvas) · **Butuh:** 13-be, 05-ui (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `design/PROMPT.md` A5

## Cara kerja (single-shot, Claude Design)
Kamu mengerjakan **kode UI sungguhan** (React + TypeScript + Tailwind v4) di repo ini memakai skill coding UI-mu, bukan membuat artboard di kanvas. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol, termasuk bagian "Eksekutor Claude Design"), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Pakai komponen `components/ui/*` dan token dari tugas `05-ui`; jangan menduplikasi. Verifikasi visual wajib lewat render nyata (`make shot`) pada 360 px dan 1280 px, terang dan gelap. Jangan bertanya balik: ambil keputusan paling sederhana yang konsisten dengan token dan catat di "Laporan akhir". Selesai hanya bila semua kriteria lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/src/routes/home/**` (mengganti placeholder cangkang), `apps/web/src/components/home/**`.

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

> Backend, kontrak API, dan hook (`src/hooks/*`) fitur ini sudah selesai di tugas `13-be`. Pakai apa adanya; jangan menulis ulang atau menambah hook baru kecuali mutlak perlu (catat di Laporan akhir). Komponen dasar dari `05-ui` dipakai, bukan diduplikasi.

## Beranda (`/`)
Web Beranda (`/`): sapaan + tanggal (Masehi, zona org), kartu "Perlu tindakan Anda" (disposisi, TTD, review) yang menaut ke halaman terkait, kartu jadwal terdekat, kartu saldo kas, pintasan cepat (3–4 tombol besar sesuai izin: Surat baru, Unggah dokumen, Catat kas, Absensi kajian), aktivitas terbaru. Skeleton saat memuat; satu `useDashboard()`; `refetchOnWindowFocus`. Tidak ada state global.

## Kriteria penerimaan
1. `make test-web`: Beranda per role (MSW): kartu hanya muncul bila blok ada pada respons; skeleton saat memuat; tautan kartu "Perlu tindakan Anda" menuju halaman yang benar; pintasan cepat sesuai izin.
2. Dengan stack hidup dan `make seed` penuh (`13-be`), `make shot` (ID=13-ui) path `/` untuk tiap role (`admin`, `ketua`, `sekretaris`, `bendahara`, `anggota`) di 360×640 dan 1280×800 terang+gelap: tanpa overflow; saldo kas hanya tampil untuk role berhak.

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
  - K1 `make test-web` -> 51 file / 359 tes hijau; `routes/home/home.test.tsx` (6 tes MSW): skeleton, super_admin semua blok + tautan kartu (`/surat/masuk?tab=disposisi`, `/dokumen?tab=perlu`, `/surat/keluar?status=review`, `/surat/masuk?status=baru`), anggota tanpa saldo/aktivitas/pintasan tulis, bendahara saldo `Rp 500.000`, modul masjid OFF, galat + coba lagi.
  - K2 `make shot ID=13-ui` (admin) dan `13-ui-{ketua,sekretaris,bendahara,anggota}` path `/` 360x640 & 1280x800 terang+gelap -> tanpa overflow; PNG dilihat dan diperbaiki (daftar dibatasi, jarak, wrap nama petugas). Saldo hanya admin/ketua/bendahara.
  - U1 `make lint` (eslint+tsc) hijau, `make build` OK, `make check` hijau.
  - Alur nyata Playwright (skrip sekali pakai, dihapus): login 5 role, semua tautan beranda dibuka ke halaman tujuan (tanpa 403/404), klik kartu, toggle modul masjid OFF (kartu jadwal/kajian/saldo & pintasan masjid hilang, tanpa celah, tanpa overflow) lalu ON lagi; 0 error konsol. Tangkapan OFF: `design/screens/13-ui/home-masjid-off-360.png`.
- Deviasi / keputusan konservatif:
  - Blok dirender hanya bila field ada (`!== undefined`); baris "Perlu tindakan" hanya bila hitungan > 0, selain itu pesan "Semua beres". Baris tanpa izin tujuan (mis. disposisi untuk anggota) tanpa tautan.
  - Pintasan: "Surat baru" -> `/surat/keluar/baru` (cadangan "Surat masuk baru" bila tak bisa menulis surat keluar), maks. 4. "Catat kas" -> `/kas` (halaman kas belum punya deep link ke form).
  - Kolom desktop memakai CSS columns agar tanpa celah; daftar dibatasi (jadwal 5, aktivitas 6); login/logout di aktivitas ditulis ringkas.
  - `make test-web` pernah sekali gagal pada `surat-masuk.test.tsx` (flaky saat beban, lulus saat diulang); bukan bagian tugas ini.
- Perubahan di luar Kepemilikan: `design/screens/13-ui*` (bukti visual) saja.
- Yang gagal / belum selesai: -
