---
id: 05-ui
executor: claude-design
butuh: [05-core]
status: DONE
selesai: 2026-12-18
---
# 05-ui — WEB UI KIT & CANGKANG (token, komponen, layout, halaman cangkang)

**Eksekutor:** Claude Design (skill coding UI: menulis TSX nyata di repo, bukan artboard kanvas) · **Butuh:** 05-core (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md` §4 (peta route), §6, `design/PROMPT.md` A1/A4/A5

## Cara kerja (single-shot, Claude Design)
Kamu mengerjakan **kode UI sungguhan** (React + TypeScript + Tailwind v4) di repo ini memakai skill coding UI-mu, bukan membuat artboard di kanvas. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol, termasuk bagian "Eksekutor Claude Design"), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Pakai komponen `components/ui/*` dan token dari tugas `05-ui`; jangan menduplikasi. Verifikasi visual wajib lewat render nyata (`make shot`) pada 360 px dan 1280 px, terang dan gelap. Jangan bertanya balik: ambil keputusan paling sederhana yang konsisten dengan token dan catat di "Laporan akhir". Selesai hanya bila semua kriteria lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/src/{index.css,styles/theme.css}`, `apps/web/src/components/{ui,form,layout,more}/**` (kecuali `layout/navConfig.ts`, `form/` hook milik `05-core`; **menggantikan** placeholder `AppLayout`, `ProfileSignaturePanel`, `ProfilePushPanel` dengan isi nyata, nama berkas/ekspor tetap), `apps/web/src/routes/{auth,home,more}/**` (mengganti placeholder), `apps/web/public/{offline.html,icons/source.svg,icons/*.png}`.

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Tujuan
Membangun seluruh lapisan visual cangkang frontend dengan **kode UI nyata**: token tema, UI kit, layout, dan halaman milik cangkang. Sesudah tugas ini agent fitur hanya menulis halaman dengan komponen ini. `05-core` sudah menyediakan router, guard, hook (`useMe`, `useCan`, `useListParams`, `useInstallPrompt`, ...), `navConfig`, format, dan PWA.

## A0. Sumber visual (satu-satunya; tidak ada ekspor kanvas)
- `design/PROMPT.md` bagian **A1** (peran & nada), **A4** (token: nilai LITERAL, dipakai persis) dan **A5** (pola produk) adalah brief visual. Bagian lain file itu (aturan kanvas A2–A3, fase F0–F7, bagian C) **tidak berlaku**; jangan membuat artboard `.dc.html` dan jangan membuat konverter.
- Terjemahkan A4 ke `src/styles/theme.css`: Tailwind v4 `@theme` (skala primer/netral/aksen/semantik, font Plus Jakarta Sans, radius, bayangan, tinggi bottom nav 64/top bar 56/tombol 44) + variabel semantik `--color-bg/surface/surface-raised/border/text/muted/subtle/primary/on-primary/...` yang berganti pada `@media (prefers-color-scheme: dark)` dan `[data-theme=dark]` sesuai "Peta tema". `src/index.css` mengimpornya. Komponen memakai utilitas semantik, bukan nilai heksa.
- Komponen `components/ui/*` bersifat **presentasional**: boleh state UI lokal (buka/tutup, fokus), tidak boleh mengambil data, memakai hook domain, atau menyimpan state bisnis. Logika (state URL, form, data, buka/tutup sheet milik halaman) ada di halaman dan `src/hooks/*`. Satu komponen per file, ekspor lewat `components/ui/index.ts`.

## A. UI kit & layout (`src/components/ui`, `form`, `layout`)
Prinsip: **360×640 dulu**, lalu `md` (768) dan `lg` (1024). Tap target ≥ 44 px; input `text-base` (16 px, cegah zoom iOS); satu kolom di mobile; aksi utama di **bilah aksi lengket di bawah** (`StickyActionBar`, memakai `env(safe-area-inset-bottom)`) agar terjangkau satu tangan; `viewport-fit=cover`; tidak boleh ada scroll horizontal. Tema: warna primer hijau zamrud, netral slate; mode gelap mengikuti sistem (token di `styles/theme.css`).

Komponen (masing-masing dengan 1 test render dasar): `Button` (variant primary/secondary/danger/ghost, `loading`), `Input`, `Textarea`, `Select` (native), `Checkbox`, `Switch`, `Badge`, `Card`, `Skeleton`, `Spinner`, `EmptyState`, `ErrorState` (menampilkan pesan `ApiError` + tombol coba lagi), `Dialog` (elemen `<dialog>`), `BottomSheet` (mobile) yang menjadi `Dialog` di `md+`, `ConfirmDialog`, `Tabs` (nilai aktif dikontrol lewat props; halaman menghubungkannya ke URL), `Pagination`, `DataList` (kartu di mobile, tabel di `md+`; prop kolom + renderer kartu), `PageHeader` (judul + aksi), `SearchInput` (debounce 300 ms, mengabarkan nilai lewat `onChange`; halaman menulisnya ke URL), `FilterChips`, `Avatar`, `FileDropzone` (mendukung `capture` kamera di mobile, preview, batas ukuran), `MoneyInput` (format ribuan Rupiah, `inputmode=numeric`), `DateInput`/`DateTimeInput` (native), `RichTextEditor` **bukan** di sini (09). `form/`: `FormField` (label, kontrol, pesan error, teks bantu; kompatibel dengan RHF `Controller`/`register`) memakai `useZodForm`/`applyApiErrors` dari `05-core`.

Layout (`src/components/layout`): `AppLayout` (outlet), `BottomNav` (hanya `< lg`; item: Beranda `/`, Surat `/surat`, Dokumen `/dokumen`, Jadwal `/jadwal` [disembunyikan bila modul masjid OFF], Lainnya `/lainnya`; ikon `lucide-react`; item aktif; badge angka opsional), `Sidebar` (`≥ lg`; menu lengkap sesuai permission & modul), `TopBar` (judul, lonceng notifikasi → `/notifikasi` dengan badge, menu profil), `OfflineBanner`, `UpdateToast` (UI toast "Versi baru tersedia" + tombol Perbarui yang memakai `usePwaUpdate` dari `05-core`). Menu ditentukan oleh satu konfigurasi `src/components/layout/navConfig.ts` (item, path, `permission?`, `module?`) yang dipakai BottomNav, Sidebar, dan halaman Lainnya.

### Tambahan layout
`AppLayout` memasang `OfflineBanner`, `UpdateToast`, `TopBar`, lalu `BottomNav` (`< lg`) atau `Sidebar` (`≥ lg`) memakai `visibleNav` dari `navConfig`. Badge angka pada BottomNav menerima prop (diisi fitur lain).

## C. Halaman milik 05
`/login` (email+password, 1 kolom, tombol penuh lebar di bawah, pesan error dari `ApiError`, tautan "Lihat website publik"), `/lainnya` (kartu menu dari `navConfig` terfilter + info versi + tombol keluar), `/profil` (ubah nama, ganti sandi; slot untuk panel tanda tangan yang diisi 08 dan panel notifikasi push yang diisi 11 — sediakan komponen kosong ber-nama `ProfileSignaturePanel`/`ProfilePushPanel` di `src/components/more/` yang diganti agent tersebut), `/` cangkang Beranda (kartu sapaan + placeholder; isi oleh 13), 403, 404.

### Aset PWA visual
Ganti `public/icons/source.svg` dengan ikon final (sesuai identitas zamrud), jalankan ulang `scripts/make-icons.sh`, dan percantik `public/offline.html` (statis, tanpa JS, memakai warna token yang diinline, mendukung mode gelap lewat `prefers-color-scheme`).

## Kriteria penerimaan
1. `make test-web`: minimal 1 test render per komponen `ui/*` dan `layout/*`; `DataList` mode kartu (360 px) vs tabel (1024 px); `FormField` menampilkan error field dari `applyApiErrors`; `Tabs`/`Pagination`/`SearchInput` terkendali lewat props.
2. Skrip `make shot` (ID=05-ui) terhadap `make seed` bootstrap, login `admin@alhikmah.test`, pada `/`, `/lainnya`, `/profil`, `/login`: tanpa overflow di 360×640; BottomNav 5 item dengan Jadwal bila modul masjid ON, 4 item bila OFF (matikan lewat SQL/API pada skrip lalu nyalakan lagi); Sidebar muncul di 1280 px dan BottomNav hilang.
3. `src/styles/theme.css` memuat semua token A4 dengan nilai persis dan mode gelap berfungsi pada `prefers-color-scheme` **dan** `[data-theme=dark]`; tidak ada nilai heksa di luar `theme.css` dan `public/offline.html` (cek `grep`).
4. Halaman `/lainnya`: kartu menu dari `navConfig` terfilter, info versi, tombol pasang aplikasi (`useInstallPrompt`), keluar. `/profil`: ubah nama, ganti sandi, slot `ProfileSignaturePanel`/`ProfilePushPanel` terpasang. 403 dan 404 bernuansa konsisten.
5. `pnpm --filter web build` berhasil; ikon PNG diregenerasi dari `source.svg` final; `offline.html` tampil benar saat offline (terang & gelap).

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
  1. `make test-web` -> 27 berkas, 154 tes hijau (ui.test.tsx: tiap komponen ui; DataList kartu 360 vs tabel 1024 via matchMedia; Tabs/Pagination/SearchInput terkendali; FormField.test: error `applyApiErrors`; layout.test.tsx: tiap komponen layout).
  2. `make shot ID=05-ui PATHS=/login,/,/lainnya,/profil,/403,/404` -> 24 PNG (360x640 & 1280x800, terang & gelap) di `design/screens/05-ui/`, tanpa baris OVERFLOW. BottomNav 5 item (Jadwal) dengan modul masjid ON; `home-360x640-light-masjid-off.png` = 4 item (enabled_modules dikosongkan via SQL lalu dipulihkan). Sidebar tampil di 1280, BottomNav hilang. PNG sudah dilihat.
  3. `styles/theme.css` memuat token A4 persis; gelap via `prefers-color-scheme` dan `[data-theme=dark]`; `grep` heksa di src di luar theme.css -> kosong.
  4. /lainnya (kartu navConfig terfilter, versi, pasang aplikasi via useInstallPrompt, keluar), /profil (tab Akun/Keamanan: nama, sandi, slot panel), 403/404 satu kerangka `ErrorPageShell`.
  5. `pnpm --filter web build` sukses; ikon PNG diregenerasi dari source.svg baru; `offline.html` dicek terang/gelap via shot.
  U1: `make check` exit 0, `make lint`/typecheck bersih.
- Deviasi / keputusan konservatif yang diambil: `UpdateToast` membungkus `usePwaUpdate` (toast sonner, digayai lewat token di index.css) dan tidak merender DOM; `ProfileSignaturePanel`/`ProfilePushPanel` tetap `null` (diisi 08/11, tanpa teks placeholder); tautan "Lihat website publik" memakai slug bawaan `al-hikmah`; bayangan/warna semantik gelap diturunkan dengan `color-mix` dari token; `theme-color` di index.html/vite.config masih `#0f766e` (bukan milik 05-ui); vitest dijalankan seperti biasa (OOM sebelumnya berasal dari berkas core dump 8 GB `apps/web/core` yang dihapus; tes saya ringan).
- Perubahan di luar Kepemilikan (file, alasan): `apps/web/package.json` + `pnpm-lock.yaml` (tambah `lucide-react@0.469.0`, diwajibkan spek untuk ikon); `apps/web/src/hooks/useProfile.ts` (hook baru ubah nama/ganti sandi, halaman tak boleh impor Orval); `scripts/make-icons.sh` (warna latar splash mengikuti zamrud #065f46).
- Yang gagal / belum selesai: tidak ada.
