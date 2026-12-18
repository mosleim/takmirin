---
id: 14-qa
executor: sonnet
butuh: [13-be, 13-ui, 06-ui, 07-ui, 08-ui, 09-ui, 10-ui, 11-ui, 12-ui]
status: DONE
selesai: 2026-12-18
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

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti (perintah -> ringkasan hasil; satu baris per kriteria penerimaan):
  1. `make e2e` mandiri (reset DB + seed + fixture org B + build web prod + Playwright + `e2e/check-pdfs.sh`): **53 lulus, 1 dilewati** (tes "tombol aksi di sepertiga bawah" khusus proyek `mobile`, dilewati di `desktop`), 8,3 mnt, `EXIT=0`. Diulang di dalam `make verify` #1 dan #2: masing-masing 53 lulus (8,3 / 8,2 mnt) = **tiga kali berturut-turut hijau**. Suite: `auth` (login, menu per role vs matriks spek, 403, logout), `layout` (25 rute + 5 detail x 5 role x 2 viewport tanpa scroll horizontal, BottomNav/Sidebar, aksi di 1/3 bawah), `pwa` (manifest, SW, offline, prompt pembaruan, Cache Storage), `letters-out` (alur penuh + 30 paralel), `letters-in`, `org`, `masjid`, `kas`, `security`, `documents`. Tangkapan layar: `e2e/artifacts/layout/*.png` (admin, tiap rute, mobile + desktop; digenerate tiap run, di-`.gitignore`).
  2. `README.md`, `docs/ARCHITECTURE.md` (Mermaid: alur request, penomoran & TTD, masjid & worker; keputusan final; deviasi), `docs/OPERATIONS.md` (env, VAPID, backup, compose prod + reverse proxy TLS, iOS push, keamanan, batasan) ada; sampel `docs/samples/` (kwitansi, laporan kas, `env.prod.example`) dirujuk dari README/OPERATIONS.
  3. Clone bersih: `git clone` ke direktori kosong, `.env` dari `.env.example` (hanya port host diubah karena bentrok), `COMPOSE_PROJECT_NAME=takmirin-clone make reset-db && make verify`: **hijau** (`EXIT=0`): reset-db + check + spec-check + generate-check + test-api + test-web (52 berkas/361 tes) + e2e (53 lulus) + check-pdfs; total 992 dtk (~17 mnt) termasuk unduh modul Go/paket pnpm dan membangun ulang volume (satu-satunya intervensi: port host di `.env` karena bentrok).
  4. `make generate-check` ("diff nol"), `make check` (check-rules ok, 23 tugas valid, lint), `make spec-check` (153 operasi) di dalam `make verify` #1/#2; `make spec-lint`: "Woohoo! Your API description is valid".
  5. Operasi OpenAPI: **153**. Test Go: 28 paket `ok`, 132 fungsi `Test*` tingkat atas (`go test ./... -list`; plus subtes) pada `make test-api`. Test web: **52 berkas / 361 tes** lulus. Test e2e: **54** (53 lulus + 1 dilewati by design). `git grep -n "NOT_IMPLEMENTED\|NotImplemented" -- . ':!*.gen.go'` hanya menemukan teks dokumen spek (`specs/00-OVERVIEW.md`, laporan 04/14); handler 501 di router diganti 404 NOT_FOUND dan helper `httpx.NotImplemented` + konstanta dihapus; `Unimplemented*` di `api.gen.go` adalah keluaran bawaan oapi-codegen yang tidak dipakai.
  6. `pendingTags` dihapus dari `apps/api/internal/app/server/server_test.go` (variabel + semua percabangannya); `TestRoutesMatchSpec` dan `TestRBACMatrix` hijau.
  7. `git grep -n "Password123\|JWT_SECRET"` (di luar `specs/`): hanya `.env.example`, `apps/api/cmd/seed`, `README.md`, `docs/*`, `docs/samples/env.prod.example` (nilai `GANTI-...`), komentar `docker-compose.prod.yml`, kode `config.go`/`config_test.go`/`testutil` (nama variabel, bukan nilai), `e2e/support/helpers.ts` + `scripts/shot.mjs` (sandi seed dev yang sama). Tidak ada rahasia sungguhan; pasangan VAPID di `env.prod.example` adalah kunci contoh sekali pakai (dilabeli).
  8. `make build` -> image `takmirin-api`/`takmirin-web` terbangun; `docker compose -f docker-compose.prod.yml --env-file docs/samples/env.prod.example up -d` -> `http://127.0.0.1:8081/api/v1/health` = `{"data":{"db":"ok",...}}`, `/login` 200, `/sw.js` `Cache-Control: no-cache`; migrasi prod (`scripts/migrate.sh` lewat image tools, sesuai OPERATIONS) 9 migrasi sukses dan login salah -> 401; lalu `down -v`.
  9. `make tasks`: 01-13-ui `DONE`; `make tasks-check` ok (dijalankan di `make verify`). (Bagian "tidak ada berkas bagian Laporan akhir" dibaca sebagai: tidak ada placeholder tersisa di laporan ini.)
  10. Ringkasan akhir proyek di bawah (<= 30 baris) dan di `README.md` "Status proyek".
  Durasi: `make verify` penuh (check, spec-check, generate-check, test-api, test-web, e2e) 820 dtk (#1) dan 821 dtk (#2) di papan arm64 8 inti.
- Deviasi / keputusan konservatif yang diambil:
  - **Offline halaman publik**: SW semula selalu jatuh ke `offline.html` saat navigasi gagal; spek C.3 meminta `/p/al-hikmah` tampil. `sw.ts` kini menyajikan cangkang SPA (precache `index.html`) untuk navigasi `/p/*` (data dari cache `api-public`), rute lain tetap `offline.html`.
  - Uji offline memakai server uji yang dapat "dimatikan" (`e2e/support/pwa-server.mjs`), karena `context.setOffline` Playwright tidak memengaruhi request milik service worker. Prompt pembaruan diuji dengan versi v2 yang diturunkan dari build v1 (byte `sw.js` berbeda + revisi precache `index.html` baru + penanda di HTML), bukan dua build penuh; halaman harus dibuka ulang sekali agar dikendalikan SW (kondisi pemakai nyata) sebelum update.
  - Alur surat keluar: buat/ajukan/TTD lewat API, **persetujuan + nomor lewat UI** (Tiptap & pad TTD tidak ditulis ulang di Playwright); verifikasi publik lewat UI. Penomoran paralel (30) murni API sesuai spek.
  - Privasi "Hamba Allah" sebagai Sekretaris: matriks RBAC final tidak memberi Sekretaris `kas:read`/`donors:read` sama sekali (403), jadi yang diuji: Ketua/Bendahara/Admin melihat nama asli, Sekretaris 403, laporan publik (JSON + halaman) tanpa nama donatur.
  - Isi PDF diperiksa dengan `pdftotext` (`e2e/check-pdfs.sh`, dipanggil `make e2e`; dilewati bila `E2E_ARGS` diisi) karena image Playwright tidak punya alat teks PDF: nomor surat, nama asli di kwitansi, blok Ketua + Bendahara di laporan kas.
  - `make e2e` mereset DB **dev** (`reset-db`) dan me-restart api; data dev lokal hilang (didokumentasikan).
  - `@playwright/test` ditaruh sebagai devDependency root (bukan paket workspace baru) agar `pnpm-workspace.yaml` tak berubah; ikut terpasang di build image web prod (tidak ikut ke image akhir).
  - Fixture org kedua (C.10) = `e2e/fixtures/org-b.sql` dimuat via `psql` di target `make e2e` (e2e tidak punya klien SQL).
  - Tipe e2e tidak dicek `tsc` di `make lint` (`@types/node` tak ter-resolve dari `e2e/`); Playwright mentranspilasi sendiri.
  - Compose prod: `env_file: ${ENV_FILE:-.env}` dan `${WEB_PORT:-80}` ditambahkan agar uji asap "env contoh di port 8081" tanpa menyentuh `.env` asli.
  - Menu pengaturan: untuk "sidebar tanpa tautan ke /pengaturan" semua item pengaturan (Kop, Penomoran, Modul, Situs Publik) ditambahkan ke Sidebar (di desktop `/lainnya` tidak terjangkau); tidak dibuat halaman hub baru.
- Perubahan di luar Kepemilikan (file, alasan):
  - Tindak lanjut review (semua kecil dan terarah): `Makefile` (`reset-db` me-restart api setelah migrasi = akar 500 cache pgx basi; target `e2e`), `package.json`/`pnpm-lock.yaml` (`@playwright/test`), `.env.example` + `docker-compose.prod.yml` (dokumentasi VAPID_*/TRUSTED_PROXY wajib, ENV_FILE/WEB_PORT).
  - Web: `src/routes/index.tsx` + `src/routes/more/RouteErrorPage.tsx` (+tes): ErrorBoundary di setiap rute tingkat atas (500 `/auth/me` tak lagi jatuh ke halaman React Router); `src/sw.ts` (fallback `/p/*`); `components/ui/MoneyInput.tsx` (+`ui.test.tsx`): bagian setelah koma dibuang (`1.250.000,50` -> 1.250.000, bukan 125.000.050); `components/dokumen/VerifyFileCheck.tsx` (+`dokumen.test.tsx`): teks ketidakcocokan menyebut kemungkinan memilih berkas asli sebelum ditandatangani; `components/ui/Switch.tsx` (area ketuk 56x44, visual tetap 48x28); `components/layout/navConfig.ts` (pengaturan di sidebar); `routes/surat-keluar/pages/surat_keluar__id.tsx` (label "Buka dokumen" netral saat Terbit, nama penandatangan wrap bukan truncate) + tes regresi dobel-klik Setujui (dua klik sinkron -> 1 request) di `surat-keluar.test.tsx`; `index.html` + `vite.config.ts` (`theme-color` #0f766e -> #065f46 selaras zamrud); `vitest.config.ts` (`testTimeout`/`hookTimeout` 30 dtk) + `surat-masuk.test.tsx` (kedua parameter filter ditunggu dalam satu `waitFor`) + `hooks/useSchedules.test.tsx` (cast tipe setelah `from`/`to` wajib).
  - Backend/kontrak: `packages/openapi/openapi.yaml` (`listSchedules` `from`/`to` `required: true`, deskripsi 62 hari) lalu `make generate` (`schedule/api/api.gen.go`, `spec/openapi.yaml`, Orval) + `schedule/service.go` (hapus cek nil); `internal/platform/httpx/oapi_validator.go` (daftarkan DOCX/XLSX: unggahan `.docx` dengan Content-Type asli semula 422 padahal bisa dibaca peramban; diverifikasi curl dan `e2e/tests/documents.spec.ts`); `internal/app/server/{router.go,server_test.go}` + `platform/httpx/problem.go` (hapus stub 501/`pendingTags`); `modules/kas/service.go` (ringkasan audit "Mencatat pemasukan kas Infaq Jumat Rp 1.000.000" menggantikan "kas in infaq_jumat Rp 1000000"); `packages/db/queries/site.sql` + `modules/site/service.go` + `site_test.go` + `db/gen/site.sql.go` (halaman publik baru `sort_order` = maks + 1, bukan 0 paling atas); `internal/platform/README.md` (scope seq `letters_out`).
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada kriteria yang gagal. **Tindak lanjut review yang TIDAK/BELUM tuntas** (beserta alasan):
  - (4) Approve surat keluar masih menahan koneksi DB + kunci penomoran selama render Chromium; hanya **dicatat sebagai risiko** di `docs/OPERATIONS.md` bagian 6 (batas praktis ~35 persetujuan paralel per org, 30 paralel lulus ~25 dtk). Menggeser render ke luar transaksi bertentangan dengan keputusan final (render di dalam transaksi agar tanpa nomor bolong).
  - (9) Hanya ringkasan audit modul kas yang diformat ulang; ringkasan modul lain tidak diaudit satu per satu.
  - (12) Font Google (`index.css` `@import`) dan gambar Markdown eksternal tetap dimuat dari luar: dicatat sebagai risiko privasi di `docs/OPERATIONS.md`; menanam font lokal membutuhkan dependensi baru (di luar lingkup tugas QA). Tidak ada halaman hub `/pengaturan` baru.
  - (14) Angka seed kas manual 62 (bukan 61) dikoreksi hanya di `docs/OPERATIONS.md`; laporan `specs/tasks/13-be-dashboard-seed.md` (bukan milik tugas ini) dibiarkan.
  - (3) Akar flaky: `testTimeout` vitest 5 dtk sama dengan `asyncUtilTimeout` 5 dtk sehingga `waitFor` tak sempat gagal sendiri di bawah beban (impor lazy rute + 8 worker jsdom), ditambah satu asersi `surat-masuk.test` yang tak ditunggu (parameter `category` baru tiba setelah render ulang). Keduanya dibenahi; `make test-web` hijau pada `make verify` #1, #2, dan clone bersih (3 run penuh), tetapi flaky intermiten tidak dapat dibuktikan hilang selamanya.
  - Seed dev masih memakai Content-Type `application/octet-stream` untuk docx (sekarang tak perlu lagi); tidak diubah.
- Ringkasan akhir proyek (<= 30 baris):
  - **Apa yang ada**: Takmirin = Go (chi, pgx, sqlc) + React 19 PWA; 153 operasi OpenAPI, 18 modul backend (satu per tag), 14 fitur web; surat masuk/disposisi, surat keluar (templat, review, penomoran atomik, TTD berjenjang + Lembar Pengesahan + verifikasi publik), dokumen unggahan, struktur/anggota (impor CSV), situs publik, modul masjid (jadwal imam/khatib, kajian, kas, donatur/donasi/rutin, laporan kas PDF + publik, notifikasi + Web Push, worker), dashboard per role, audit, RBAC 5 role.
  - **Cara menjalankan**: hanya Docker + make. `make dev`, `make seed` (akun `*@alhikmah.test`, sandi `Password123!`), `make verify` (check + spec + generate + test + e2e), `make e2e`, `make build`; produksi: `docker-compose.prod.yml` + env (lihat `docs/OPERATIONS.md`: VAPID wajib, TRUSTED_PROXY, migrasi manual, backup DB + volume).
  - **Kualitas**: 361 tes web, 28 paket tes Go (Postgres asli), 54 tes e2e (mobile 360x640 + desktop 1280x800), aturan keras ditegakkan `make check`, generate-check diff nol.
  - **Deviasi utama**: lihat daftar di atas dan `docs/ARCHITECTURE.md` bagian 6 (offline `/p/*`, kontrak `listSchedules`, validator multipart DOCX, urutan halaman baru).
  - **Risiko tersisa**: (a) persetujuan surat massal (>~35 paralel per org) dapat timeout; (b) halaman publik memuat font Google & gambar Markdown eksternal (IP pengunjung bocor ke pihak ketiga); (c) tanpa email/WhatsApp, push iOS hanya setelah dipasang ke Layar Utama; (d) satu organisasi per user, berkas di disk lokal (belum S3); (e) migrasi produksi manual; (f) TTD adalah bukti keutuhan, bukan sertifikat elektronik tersertifikasi.
