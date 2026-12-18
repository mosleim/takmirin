---
id: 06-ui
executor: claude-design
butuh: [06-be, 05-ui]
status: DONE
selesai: 2026-12-18
---
# 06-ui — ORGANISASI — halaman web (anggota, periode, struktur)

**Eksekutor:** Claude Design (skill coding UI: menulis TSX nyata di repo, bukan artboard kanvas) · **Butuh:** 06-be, 05-ui (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `design/PROMPT.md` A5

## Cara kerja (single-shot, Claude Design)
Kamu mengerjakan **kode UI sungguhan** (React + TypeScript + Tailwind v4) di repo ini memakai skill coding UI-mu, bukan membuat artboard di kanvas. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol, termasuk bagian "Eksekutor Claude Design"), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Pakai komponen `components/ui/*` dan token dari tugas `05-ui`; jangan menduplikasi. Verifikasi visual wajib lewat render nyata (`make shot`) pada 360 px dan 1280 px, terang dan gelap. Jangan bertanya balik: ambil keputusan paling sederhana yang konsisten dengan token dan catat di "Laporan akhir". Selesai hanya bila semua kriteria lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/src/routes/organisasi/**`, `apps/web/src/components/organisasi/**`.

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

> Backend, kontrak API, dan hook (`src/hooks/*`) fitur ini sudah selesai di tugas `06-be`. Pakai apa adanya; jangan menulis ulang atau menambah hook baru kecuali mutlak perlu (catat di Laporan akhir). Komponen dasar dari `05-ui` dipakai, bukan diduplikasi.

## Web

Halaman (semua dengan state di URL, loading skeleton, error state, empty state):
- `/organisasi/anggota`: daftar (`DataList`: kartu di mobile berisi foto, nama, jabatan, status), pencarian, filter status & jabatan (chips), pagination; FAB "Tambah" (permission `members:write`). Role `anggota` melihat versi terbatas tanpa tombol aksi.
- `/organisasi/anggota/:id`: detail + riwayat jabatan; tab "Data" / "Jabatan"; edit via `BottomSheet` form; unggah foto dengan kamera (`FileDropzone capture`); hapus dengan `ConfirmDialog`.
- Form anggota (RHF + zod, 1 kolom, `StickyActionBar` Simpan): nama, no anggota, jenis kelamin, tgl lahir, telepon (`inputmode=tel`), email, alamat, tgl gabung, status.
- Impor CSV (`BottomSheet` bertahap): unduh template → pilih file → pratinjau (jumlah valid/tidak valid, daftar baris bermasalah) → konfirmasi → hasil.
- `/organisasi/periode`: daftar periode, tambah/ubah, tombol "Jadikan aktif".
- `/organisasi/struktur`: pilih periode (select, state di URL), **org chart**: di mobile pohon bertingkat yang dapat dilipat (indentasi + garis konektor CSS, kartu jabatan berisi pemegang + avatar), di `lg` pohon horizontal dengan konektor; kelola jabatan (tambah anak, ubah, hapus, urutkan naik/turun lewat `sort_order`) dan tugaskan anggota (pencarian anggota dalam sheet) bagi `structure:write`.
- Route: `routes.tsx` memakai `requirePermission` (`members:read`, `structure:read`) dan menyembunyikan aksi tulis lewat `useCan`.

## Kriteria penerimaan
1. `make test-web`: render daftar anggota (kartu di 360 px, tabel di 1024 px), form validasi, impor alur tiga langkah (MSW), org chart lipat/buka; filter dan tab tersimpan di URL.
2. Dengan stack hidup dan `make seed` bootstrap, lewat `make shot` (ID=06-ui) semua halaman `/organisasi/*` tanpa overflow di 360×640 dan tombol aksi utama berada di bagian bawah layar; data contoh dibuat lewat UI/API oleh skrip dan dicatat.
3. Role `anggota` melihat versi terbatas tanpa tombol aksi (verifikasi dengan login `anggota@alhikmah.test`).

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
  - K1: `make test-web` -> 43 file, 244 tes hijau; `routes/organisasi/organisasi.test.tsx` (10 tes): kartu 360 px vs tabel 1024 px, filter status ke URL, form validasi (nama, telepon), impor 3 langkah (MSW), org chart lipat/buka, periode di URL, tab di URL, empty state.
  - K2: `make reset-db && make seed` (data dibuat skrip seed lewat router/handler) lalu `make shot ID=06-ui PATHS=/organisasi/anggota,/organisasi/periode,/organisasi/struktur` (+ detail anggota dan `?tab=jabatan`) -> tanpa baris OVERFLOW pada 360x640 dan 1280x800, terang+gelap; PNG diperiksa visual di `design/screens/06-ui/`; aksi utama di StickyActionBar bawah.
  - K3: `make shot ROLE=anggota` pada daftar dan detail anggota -> tanpa tombol aksi/filter, hanya nama, foto, jabatan; juga dites (tes "role anggota").
  - U1: `make check` (rules, tasks-check, lint, typecheck) dan `make build` hijau; `make verify` penuh (e2e) tidak dijalankan di tugas ini.
- Deviasi / keputusan konservatif yang diambil:
  - "FAB Tambah" diganti `StickyActionBar` (selaras U3). Tombol Impor CSV ada di header halaman.
  - Filter "jabatan" tidak ada di kontrak `listMembers` (hanya `status`, `gender`); diganti chips status + jenis kelamin.
  - Riwayat jabatan: kontrak hanya memberi jabatan aktif per anggota; tab "Jabatan" menampilkan jabatan aktif + tautan ke Struktur.
  - Foto: `FileDropzone capture="user"` sesuai spek (di sebagian HP langsung membuka kamera).
  - Tipe domain diturunkan dari hook di `components/organisasi/types.ts` (lint melarang impor `api-generated` dari komponen).
  - Urutan jabatan naik/turun merenumerasi `sort_order` saudara lewat `updatePosition` (maks. beberapa pembaruan).
  - Konektor org chart memakai `components/organisasi/OrgTree.css` (hanya var(--border)); pohon horizontal `lg` bergulir di dalam kontainernya bila lebar.
- Perubahan di luar Kepemilikan (file, alasan): `design/screens/06-ui/*` (bukti `make shot`), file tugas ini.
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada.
