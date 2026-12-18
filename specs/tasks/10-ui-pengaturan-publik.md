---
id: 10-ui
executor: claude-design
butuh: [10-be, 05-ui]
status: DONE
selesai: 2026-12-18
---
# 10-ui — PENGATURAN & WEBSITE PUBLIK — halaman web

**Eksekutor:** Claude Design (skill coding UI: menulis TSX nyata di repo, bukan artboard kanvas) · **Butuh:** 10-be, 05-ui (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `design/PROMPT.md` A5

## Cara kerja (single-shot, Claude Design)
Kamu mengerjakan **kode UI sungguhan** (React + TypeScript + Tailwind v4) di repo ini memakai skill coding UI-mu, bukan membuat artboard di kanvas. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol, termasuk bagian "Eksekutor Claude Design"), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Pakai komponen `components/ui/*` dan token dari tugas `05-ui`; jangan menduplikasi. Verifikasi visual wajib lewat render nyata (`make shot`) pada 360 px dan 1280 px, terang dan gelap. Jangan bertanya balik: ambil keputusan paling sederhana yang konsisten dengan token dan catat di "Laporan akhir". Selesai hanya bila semua kriteria lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/src/routes/{publik,pengaturan}/**`, `apps/web/src/components/{publik,pengaturan}/**`.
Catatan: halaman publik untuk jadwal, kajian, dan laporan kas dibuat `11-ui` dan `12-ui` (route `/p/:orgSlug/jadwal`, `/p/:orgSlug/kajian`, `/p/:orgSlug/laporan-kas`); tugas ini menyediakan layout & navigasinya serta slot `PublicHomeWidgets`.

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

> Backend, kontrak API, dan hook (`src/hooks/*`) fitur ini sudah selesai di tugas `10-be`. Pakai apa adanya; jangan menulis ulang atau menambah hook baru kecuali mutlak perlu (catat di Laporan akhir). Komponen dasar dari `05-ui` dipakai, bukan diduplikasi.

## Web — Website publik (`/p/:orgSlug/*`, tanpa login, layout sendiri)
- `buildPublicRoutes(extra)` (stub dari 01) menjadi rute induk `/p/:orgSlug` dengan `PublicLayout` sebagai elemen; children = halaman milik 10 + `extra` (rute publik dari 11 & 12, dikumpulkan `routes/index.tsx`). Tidak ada fitur lain yang mendaftarkan rute `/p/...` dengan cara lain.
- `PublicLayout`: header (logo + nama + tombol menu), navigasi dari `getPublicSite.nav` (drawer di mobile, bar di desktop), footer (alamat, telepon, email, tautan "Masuk pengurus" → `/login`). `<title>` & meta deskripsi per halaman, Open Graph dasar.
- Halaman: beranda publik (hero nama organisasi, ringkasan alamat/kontak, tautan ke halaman-halaman; bila modul masjid aktif: kartu "Jadwal Jumat berikutnya"/"Kajian terdekat" **diisi oleh 11** — sediakan slot komponen `PublicHomeWidgets` kosong), `/p/:orgSlug/:slug` (Markdown via `react-markdown` + `remark-gfm` + `rehype-sanitize`, tipografi nyaman di 360 px), `/p/:orgSlug/struktur` (org chart publik; buat komponen pohon presentasi sendiri di `components/publik`, jangan mengimpor dari `components/organisasi`).
- Ketika `orgSlug` tidak ada → halaman 404 publik. Root `/` bagi pengunjung tanpa sesi tetap menuju `/login` (bukan situs publik).
- Offline: halaman publik ter-cache NetworkFirst (aturan 05).

## Web — Pengaturan (`/pengaturan/*`, permission sesuai)
Hub `/pengaturan` (daftar kartu) lalu:
- `profil`: ubah nama, singkatan (`short_name`, dipakai `{ORG}`), alamat, telepon, email, situs; unggah logo (kamera/berkas; pratinjau) — `org:write`.
- `kop`: edit baris kop (maks 5), toggle logo; **pratinjau kop** sebagai HTML sederhana di layar (bukan PDF).
- `penomoran`: format (input + tombol token cepat), `scope`, `reset`; **contoh nomor langsung** lewat `useNumberingPreview` (debounce 400 ms → `previewLetterNumbering`), peringatan "Perubahan tidak mengubah nomor yang sudah terbit"; rentang Ramadan per tahun (tambah/hapus baris tanggal) & zona waktu.
- `modul`: daftar modul (`listModules`) dengan `Switch`; mengaktifkan/menonaktifkan masjid → konfirmasi → invalidasi `getMe`/`listModules` agar menu langsung berubah; saklar "Laporan kas dapat dilihat publik" (`masjid_cash_public`) muncul hanya bila masjid ON.
- `pengguna` (`users:manage`): daftar user (kartu), tambah (email, nama, role, sandi awal), ubah role/aktif, reset sandi (menampilkan sandi sementara sekali dengan tombol salin), hapus; tidak bisa menghapus/menonaktifkan diri sendiri (UI + server).
- `situs` (`pages:write`): daftar halaman (urut, tombol naik/turun), editor halaman (judul, slug otomatis dari judul, `textarea` Markdown dengan tab Tulis/Pratinjau, toggle terbit & tampil di menu), hapus; tautan "Lihat di situs publik".

## Kriteria penerimaan
1. `make test-web`: layout publik (nav drawer), render Markdown tersanitasi (`<script>` dibuang), pratinjau penomoran live (MSW), saklar modul memanggil mutasi & menyembunyikan tab Jadwal di BottomNav, form pengguna, editor halaman.
2. Dengan stack hidup (seed bootstrap + 1 halaman dibuat lewat UI), `make shot` (ID=10-ui): `/p/al-hikmah`, `/p/al-hikmah/<slug>`, `/p/al-hikmah/struktur`, `/pengaturan` dan semua sub-halamannya di 360×640 tanpa overflow; semua halaman pengaturan dapat dipakai satu tangan (tombol simpan di sticky bar).
3. Mematikan modul masjid lewat UI membuat tab Jadwal hilang dan `GET /api/v1/masjid/schedules` → 404 `MODULE_DISABLED` (bukti dicatat).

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
  - K1 `make test-web` → 48 berkas / 331 tes hijau. Baru: `routes/publik/publik.test.tsx` (layout publik + drawer nav dari `getPublicSite.nav`, 404 situs/halaman/draf, tanpa panggilan `/auth/me`, struktur, `SafeMarkdown` membuang `<script>`/`onerror`/`javascript:`) dan `routes/pengaturan/pengaturan.test.tsx` (hub per role, pratinjau penomoran live dengan debounce via MSW, saklar modul memanggil `PUT /organization/modules/masjid` dan BottomNav 5 → 4 item, form pengguna + akun sendiri terkunci + sandi sementara sekali, profil null untuk kolom kosong + invalidasi `getMe`, kop maks. 5 baris, editor halaman: slug otomatis, pratinjau aman, slug dicadangkan).
  - K2 `make shot ID=10-ui PATHS=/p/al-hikmah,/p/al-hikmah/sejarah-kami,/p/al-hikmah/struktur,/p/al-hikmah/tidak-ada,/p/xx,/pengaturan,/pengaturan/profil,/pengaturan/kop,/pengaturan/penomoran,/pengaturan/modul,/pengaturan/pengguna,/pengaturan/situs,/pengaturan/situs/baru` (+ `/pengaturan/situs/<id>`) → 0 OVERFLOW pada 360×640 dan 1280×800, terang+gelap; PNG di `design/screens/10-ui/` sudah dilihat dan diperbaiki (overflow hint penomoran, tombol logo, bilah aksi ringkas). Simpan di `StickyActionBar` pada profil, kop, penomoran, editor halaman, pengguna (tambah), situs (halaman baru).
  - K3 Playwright sekali pakai (dihapus) pada stack hidup: modul masjid dimatikan lewat UI → BottomNav 5 → 4 (tab Jadwal hilang); `GET /api/v1/masjid/schedules` → `404 MODULE_DISABLED`; diaktifkan lagi → 5 item.
  - Alur nyata (Playwright, stack hidup): ubah alamat profil dan tersimpan setelah reload; buat halaman terbit ("Sejarah Kami", "Uji XSS") dan draf ("Rahasia Draf") lewat UI; situs publik tanpa sesi menampilkan yang terbit, draf → "Halaman tidak ditemukan", `/p/nonexistent` → "Situs tidak ditemukan", `/auth/me` tidak dipanggil; halaman XSS (`<script>`, `<img onerror>`, `[x](javascript:...)`) → `window.hacked` undefined, tanpa dialog, tanpa script/onerror/href javascript di DOM. Konsol: hanya "Failed to load resource ... 404" yang disengaja (situs tak ada, draf, endpoint modul nonaktif); tanpa error lain.
  - U1 `make check` ok (check-rules, tasks-check 23 valid, lint, typecheck); `make build` ok; `make generate-check` ok; `make spec-check` ok (e2e tidak dijalankan sesuai ketentuan).
- Deviasi / keputusan konservatif yang diambil:
  - Drawer menu publik di mobile memakai `Dialog` varian sheet (dari bawah), bukan panel samping; di `md+` menjadi bar tautan.
  - Nav publik dirender apa adanya dari `getPublicSite.nav` (server sudah menyertakan Jadwal/Kajian/Laporan Kas saat modul masjid ON); tautan itu mengarah ke halaman 11-ui/12-ui yang belum ada, sehingga untuk sementara jatuh ke 404 publik (`:slug`). `PublicHomeWidgets` disediakan sebagai slot kosong.
  - Logo: foto > 1 MiB (batas server) diperkecil di klien lewat kanvas (maks. 800 px, JPEG) sebelum diunggah; tersimpan langsung setelah dipilih (tanpa tombol simpan).
  - Editor halaman memakai rute sendiri `/pengaturan/situs/baru` dan `/pengaturan/situs/:id` (agar `StickyActionBar` berfungsi); urutan naik/turun menomori ulang semua halaman (0..n-1) dan hanya mengirim yang berubah.
  - Rute `/pengaturan` (hub) terbuka untuk semua yang login, isi kartu disaring izin (sumber `navConfig` grup pengaturan). Sidebar belum punya tautan ke hub (navConfig bukan milik tugas ini).
  - Tombol "Kembali" di bilah bawah profil/kop/penomoran dihapus (sudah ada tautan kembali di atas; menghemat tinggi layar 640 px).
  - Dependensi baru (dipin eksak, dicatat di `docs/VERSIONS.md`): react-markdown 9.0.3, remark-gfm 4.0.0, rehype-sanitize 6.0.0 (wajib oleh spek). HTML mentah tidak diaktifkan (`skipHtml`, tanpa rehype-raw) + sanitasi skema bawaan.
- Perubahan di luar Kepemilikan (file, alasan):
  - `apps/web/src/hooks/useOrganizationProfile.ts` (baru): hook profil org + unggah logo (belum ada dari 10-be).
  - `apps/web/src/hooks/usePageReorder.ts` (baru): simpan urutan halaman dengan satu toast.
  - `apps/web/package.json`, `pnpm-lock.yaml`, `docs/VERSIONS.md`: dependensi markdown.
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada.
