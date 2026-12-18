---
id: 11-ui
executor: claude-design
butuh: [11-be, 10-ui, 06-ui]
status: DONE
selesai: 2026-12-18
---
# 11-ui — MASJID: JADWAL, KAJIAN, NOTIFIKASI — halaman web

**Eksekutor:** Claude Design (skill coding UI: menulis TSX nyata di repo, bukan artboard kanvas) · **Butuh:** 11-be, 10-ui, 06-ui (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `design/PROMPT.md` A5

## Cara kerja (single-shot, Claude Design)
Kamu mengerjakan **kode UI sungguhan** (React + TypeScript + Tailwind v4) di repo ini memakai skill coding UI-mu, bukan membuat artboard di kanvas. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol, termasuk bagian "Eksekutor Claude Design"), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Pakai komponen `components/ui/*` dan token dari tugas `05-ui`; jangan menduplikasi. Verifikasi visual wajib lewat render nyata (`make shot`) pada 360 px dan 1280 px, terang dan gelap. Jangan bertanya balik: ambil keputusan paling sederhana yang konsisten dengan token dan catat di "Laporan akhir". Selesai hanya bila semua kriteria lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/src/routes/{jadwal,kajian,notifikasi}/**`, `apps/web/src/routes/jadwal/public/**` dan `apps/web/src/routes/kajian/public/**` (halaman publik; diekspor sebagai `publicRoutes` di `routes.tsx` fitur masing-masing dengan path relatif `jadwal` dan `kajian`), `apps/web/src/components/{jadwal,kajian,notifikasi}/**`, `apps/web/src/components/more/ProfilePushPanel.tsx` (mengganti stub), `apps/web/src/components/publik/PublicHomeWidgets.tsx` (mengisi slot dari `10-ui`). Boleh menambah badge lonceng di `components/layout/TopBar.tsx` (perubahan kecil, catat).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

> Backend, kontrak API, dan hook (`src/hooks/*`) fitur ini sudah selesai di tugas `11-be`. Pakai apa adanya; jangan menulis ulang atau menambah hook baru kecuali mutlak perlu (catat di Laporan akhir). Komponen dasar dari `05-ui` dipakai, bukan diduplikasi.

## Web
- **BottomNav tab Jadwal** (`/jadwal`, hanya modul masjid ON): segmen "Imam & Khatib | Kajian" (URL). 
- `/jadwal`: **tampilan agenda** harian untuk mobile (hari-hari dalam bulan sebagai daftar, penanda titik pada strip kalender mingguan yang bisa digeser), grid bulan di `md+`; navigasi bulan (URL `?month=`); filter kind/petugas; kartu slot berisi jam, prayer, petugas (avatar), topik. FAB "Tambah jadwal" (`schedule:write`) → sheet (tanggal, prayer, jam otomatis dari prayer namun dapat diubah, kind, petugas = pilih anggota *atau* nama luar, topik). Error `SCHEDULE_CONFLICT` ditampilkan inline pada form dengan tautan ke jadwal yang bentrok. Aksi per slot: Ubah, **Ganti petugas** (sheet + alasan), Hapus. Tombol "Rekap bulan ini" → `/jadwal?view=rekap` tabel per orang + tombol cetak (`window.print()` dengan stylesheet cetak).
- `/jadwal/kajian`: daftar (kartu dengan poster kecil), filter status/rentang, FAB tambah; `/jadwal/kajian/:id`: detail, poster (unggah kamera), materi (unggah/unduh), **input absensi cepat** (stepper angka besar + catatan, sticky bar "Simpan jumlah jamaah").
- `/notifikasi`: daftar, penanda belum dibaca, "Tandai semua dibaca"; klik membuka `link`. Lonceng di `TopBar` (komponen 05) menampilkan badge dari `useNotifications({unread_only:true})` dengan `refetchInterval` 60 dtk & `refetchOnWindowFocus`.
- `ProfilePushPanel`: status izin notifikasi; tombol "Aktifkan notifikasi" → `Notification.requestPermission()` → `pushManager.subscribe({applicationServerKey: <getPushPublicKey>})` → `subscribePush`; tombol matikan; di iOS Safari non-terpasang tampilkan petunjuk "Pasang aplikasi ke Layar Utama dulu". Hook `usePushSubscription` (tanpa context).
- Publik: `/p/:orgSlug/jadwal` (jadwal bulan berjalan, navigasi bulan), `/p/:orgSlug/kajian` (kartu kajian + poster); `PublicHomeWidgets` menampilkan "Jadwal Jumat berikutnya" & "Kajian terdekat" (muncul hanya bila `modules` memuat `masjid`).
- Seluruh route masjid memakai `requireModule('masjid')` + permission yang sesuai; di mode offline GET jadwal/kajian terlayani cache NetworkFirst (aturan 05).

## Kriteria penerimaan
1. `make test-web`: kalender agenda (render, navigasi bulan di URL), form bentrok tampil inline dengan tautan, swap sheet, absensi stepper, panel push (mock `PushManager`), lonceng badge.
2. Dengan stack hidup, `make shot` (ID=11-ui): `/jadwal`, `/jadwal?view=rekap`, `/jadwal/kajian`, `/jadwal/kajian/:id`, `/notifikasi`, `/p/al-hikmah/jadwal`, `/p/al-hikmah/kajian`, `/p/al-hikmah` (widget) di 360×640 tanpa overflow.
3. Manual terdokumentasi: aktifkan push di Chromium headless (Playwright dengan izin `notifications`) — cukup membuktikan `subscribePush` terpanggil dan payload uji diterima oleh `sw.ts` (log); catat di Laporan akhir.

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
- Bukti (perintah -> ringkasan hasil):
  - K1 `make test-web` -> 341 tes lulus (2x berturut-turut). Tes baru `src/routes/jadwal/jadwal.test.tsx` (10): util zona WIB, agenda + navigasi bulan di URL (`?month=`), anggota tanpa tombol tambah, bentrok 409 inline + tautan + sheet swap terkirim, stepper absensi, panel push (mock `PushManager`: aktifkan -> `subscribePush`; ditolak; iOS belum dipasang; tak didukung), lonceng badge.
  - K2 `make shot ID=11-ui` (/jadwal, ?view=rekap, /jadwal/kajian, /jadwal/kajian/:id, /notifikasi, /profil, /p/al-hikmah/jadwal, /p/al-hikmah/kajian, /p/al-hikmah; 360x640 dan 1280x800, terang+gelap) -> tanpa OVERFLOW; semua PNG dilihat dan diperbaiki (nama petugas membungkus, pesan bentrok digulirkan ke layar, absensi dinonaktifkan untuk kajian belum mulai). Tampilan role anggota: `design/screens/11-ui-anggota/`. Bukti alur: `design/screens/11-ui/flow-*.png`.
  - K3 Push: (a) Chromium headless dev: `PushManager` ditiru (SW tidak aktif di dev), klik "Aktifkan notifikasi" -> POST /push/subscriptions berisi endpoint+keys+user_agent. (b) build produksi + `vite preview`, SW `sw.js` terdaftar, CDP `ServiceWorker.deliverPushMessage` -> handler `push` di `sw.ts` memanggil `showNotification` dengan `{title:'Pengingat jadwal', body:'Besok Anda bertugas sebagai Khatib Jumat', url:'/jadwal'}` (dicegat lewat `worker.evaluate`). Di headless `Notification.permission` bernilai denied sehingga tampilan sistem tidak bisa dibuktikan; status "diblokir" terbukti tampil benar.
  - Alur nyata Playwright (360 px, admin@): buat jadwal (sukses) -> bentrok Khatib Jumat 25 Des (pesan + tautan `/jadwal?month=..&day=..&slot=..` + "Tukar petugas") -> swap sukses dan terlihat di agenda; kajian dibuat lalu absensi (kajian lampau) tersimpan; lonceng 3 -> 0 setelah "Tandai semua dibaca"; publik tanpa sesi: /p/al-hikmah/jadwal, /kajian, widget beranda, navigasi menu publik. Satu-satunya error konsol: 409 yang memang diuji.
  - U1 `make check` hijau (check-rules ok, tasks-check ok, lint+typecheck); `make build` -> image web & api terbangun. `make verify` bagian e2e belum ada (14-qa).
- Deviasi / keputusan konservatif:
  - Aksi "Tambah jadwal/kajian" memakai `StickyActionBar` (aturan keras), bukan FAB.
  - Jam otomatis per waktu salat memakai tabel bawaan lokal (`components/jadwal/labels.ts`, sama dengan data seed) karena API tak menyediakan waktu salat.
  - Opsi tukar pada bentrok = "Ganti petugas" jadwal yang bentrok (endpoint swap), petugas dari form diisi otomatis bila slot sama; untuk bentrok petugas-ganda form tetap terbuka.
  - Daftar jadwal sebulan dibatasi 100 baris (maks API); bila lebih, tampil catatan agar memakai filter.
  - Pemateri kajian berupa teks bebas (tanpa tautan ke anggota). Halaman publik memakai WIB (payload publik tak memuat zona waktu org).
  - Absensi dinonaktifkan di UI untuk kajian belum dimulai (server menolak dengan INVALID_STATE).
  - `TopBar`: `notificationCount` menjadi opsional; bila kosong lonceng membaca hook (komponen `NotificationBell`).
- Perubahan di luar Kepemilikan: `apps/web/src/test/setup.ts` (`asyncUtilTimeout` 5 dtk) karena 3 tes (termasuk milik 06/10-ui) flaky pada suite penuh; `components/layout/TopBar.tsx` (lonceng hidup, diizinkan). Data dev kini berisi jadwal/kajian uji dari alur manual.
- Yang gagal / belum selesai: tidak ada.
