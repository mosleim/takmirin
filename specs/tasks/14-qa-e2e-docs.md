---
id: 14-qa
executor: sonnet
butuh: [13-be, 13-ui, 06-ui, 07-ui, 08-ui, 09-ui, 10-ui, 11-ui, 12-ui]
status: TODO
selesai:
---
# 14-qa — E2E, DOKUMENTASI, VERIFIKASI AKHIR

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 13-be, 13-ui, 06-ui, 07-ui, 08-ui, 09-ui, 10-ui, 11-ui, 12-ui (semua `DONE`) · **Referensi:** semua tugas lain, `specs/tasks/README.md`

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Repo: `e2e/**` (Playwright), layanan `e2e` di `docker-compose.yml`, target `make e2e`, `README.md`, `docs/ARCHITECTURE.md`, `docs/OPERATIONS.md`, `docs/samples/**`.
Boleh memperbaiki bug kecil di path milik tugas lain **hanya** jika ditemukan oleh e2e; catat tiap perbaikan di "Laporan akhir" (file, alasan).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Tujuan
Membuktikan seluruh produk bekerja ujung ke ujung dan menutup proyek: suite E2E, dokumentasi, dan verifikasi akhir dari clone bersih. Tugas ini tidak menambah fitur.

## C. E2E (Playwright, layanan `e2e` memakai `mcr.microsoft.com/playwright`, terhubung ke stack compose, DB di-reset sebelum suite)
Proyek Playwright: `mobile` (360×640, `isMobile`, `hasTouch`) dan `desktop` (1280×800). Suite wajib:
1. **Auth & RBAC UI** — tiap role login; menu yang terlihat sesuai matriks; akses URL terlarang → halaman 403; logout menghapus cache SW (cek `caches.keys()` kosong untuk cache API) dan sesi.
2. **Mobile layout** — untuk setiap route top-level pada peta overview §4 (per role yang berhak): `document.documentElement.scrollWidth <= innerWidth` (tanpa scroll horizontal); BottomNav terlihat (`mobile`), Sidebar (`desktop`); tombol aksi utama form berada pada 1/3 bawah layar. Screenshot disimpan sebagai artefak.
3. **PWA** — manifest terunduh & memuat field wajib (name, icons 192/512, display standalone, start_url); `serviceWorker.ready`; offline: `context.setOffline(true)` → navigasi ke `/p/al-hikmah` (cache) tampil, navigasi ke rute baru tak ter-cache → `offline.html`; **prompt pembaruan**: bangun dua versi build, daftarkan SW lama, ganti `sw.js`, picu `registration.update()` → toast "Versi baru tersedia" muncul; klik Perbarui memuat ulang halaman dengan versi baru (tidak ada reload otomatis sebelum klik); request `/api/v1/letters-in|members|documents|masjid/cash` tidak ada di Cache Storage.
4. **Alur surat keluar end-to-end** — Sekretaris buat dari template → ajukan → Ketua setujui (nomor muncul sesuai format) → Ketua & Bendahara menandatangani (giliran) → status Terbit → unduh PDF → buka `/verifikasi/{code}` publik = sah.
5. **Penomoran paralel** (level API dalam Playwright `request`): buat & setujui 30 surat paralel → nomor unik & kontigu.
6. **Surat masuk & disposisi** — buat dengan lampiran foto, disposisikan, penerima menyelesaikan, status surat otomatis selesai.
7. **Struktur & anggota** — impor CSV (template → pratinjau → komit), org chart tampil.
8. **Modul masjid** — matikan modul di Pengaturan → tab Jadwal hilang, `GET /api/v1/masjid/cash/summary` 404 `MODULE_DISABLED`; nyalakan lagi → muncul. Jadwal: bentrok ditolak; ganti petugas; kajian absensi.
9. **Kas & donatur** — input pemasukan/pengeluaran, saldo berjalan benar; catat donasi anonim → kas bertambah otomatis, kwitansi PDF terunduh; sebagai Sekretaris nama tampil "Hamba Allah", sebagai Bendahara nama asli; laporan bulanan PDF terunduh dan berisi TTD blok Ketua+Bendahara; halaman publik `/p/al-hikmah/laporan-kas` tanpa nama donatur.
10. **Keamanan dasar** — POST tanpa `X-CSRF-Token` → 403; refresh token lama dipakai ulang → sesi keluarga dicabut; akses lintas-org (buat org kedua lewat SQL fixture) → 404; cookie `access_token` httpOnly.

Seluruh suite berjalan hijau dua kali berturut-turut (cek flakiness) dengan `make e2e`.

## D. Dokumentasi
- `README.md`: apa ini, prasyarat (Docker, make), quickstart (`make dev`, `make seed`, akun demo), daftar perintah `make`, struktur repo, tautan ke `docs/`.
- `docs/ARCHITECTURE.md`: diagram alur (Mermaid): request → middleware → modul; alur penomoran & TTD; modul masjid & worker; keputusan final ringkas (tabel dari overview) + deviasi yang tercatat di "Laporan akhir" tugasmu.
- `docs/OPERATIONS.md`: variabel env (tabel), pembuatan VAPID key, backup (`pg_dump` + volume storage), menjalankan `docker-compose.prod.yml` di belakang reverse proxy TLS, catatan iOS push (hanya setelah dipasang ke Layar Utama), catatan keamanan (JWT_SECRET, `COOKIE_SECURE=true`), batasan yang diketahui.

## Kriteria penerimaan
1. `make e2e` hijau **dua kali berturut-turut** (cek flakiness) dengan seluruh suite C.1–C.10; tangkapan layar tersimpan sebagai artefak.
2. `README.md`, `docs/ARCHITECTURE.md`, `docs/OPERATIONS.md` ada dan memuat semua bagian yang diminta pada bagian D (termasuk catatan iOS push dari Laporan akhir `11-be`); sampel di `docs/samples/` dirujuk.
3. `make reset-db && make verify` hijau dari clone bersih (`git clone` ke direktori kosong + `.env` dari contoh); durasi dicatat.
4. `make generate-check`, `make check`, `make spec-check`, `make spec-lint` hijau.
5. Dicatat di Laporan akhir: jumlah operasi OpenAPI, jumlah test Go, test web, test e2e; `grep` membuktikan **tidak ada** `NOT_IMPLEMENTED`/stub tersisa.
6. `TestRoutesMatchSpec` tidak punya pengecualian lagi (`pendingTags` kosong dan dihapus).
7. Audit rahasia: `git grep -n "Password123\|JWT_SECRET"` hanya muncul di seed/dokumen/.env.example; tidak ada rahasia sungguhan.
8. `make build` membangun image prod; `docker compose -f docker-compose.prod.yml up -d` dengan env contoh menyajikan situs di port 8081 (smoke: `/api/v1/health`, `/login`, `/sw.js` header `no-cache`); lalu `down`.
9. `make tasks` menunjukkan semua tugas lain `DONE`, `make tasks-check` ok, dan tidak ada berkas bagian "Laporan akhir" di file tugas ini.
10. Ringkasan akhir proyek (≤ 30 baris: apa yang ada, cara menjalankan, deviasi dari semua tugas, risiko tersisa) ditulis di "Laporan akhir" tugas ini dan diringkas di `README.md` bagian "Status proyek".

## Laporan akhir (diisi agent saat selesai)

- Status akhir: <!-- DONE | PARTIAL; samakan dengan front-matter -->
- Tanggal:
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
- Deviasi / keputusan konservatif yang diambil:
- Perubahan di luar Kepemilikan (file, alasan):
- Yang gagal / belum selesai (wajib bila PARTIAL):
