---
id: 13-be
executor: sonnet
butuh: [04, 05-core, 06-be, 07-be, 08-be, 09-be, 10-be, 11-be, 12-be]
status: DONE
selesai: 2026-12-18
---
# 13-be — DASHBOARD (backend) + SEED LENGKAP

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 04, 05-core, 06-be, 07-be, 08-be, 09-be, 10-be, 11-be, 12-be (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `apps/api/internal/platform/README.md`, seluruh tugas `*-be` (seed memakai service yang sama dengan produksi)

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Backend: `apps/api/internal/modules/dashboard/**` (kecuali `api/api.gen.go`), `packages/db/queries/dashboard.sql`, `apps/api/cmd/seed/**` (memperluas seed bootstrap `04`).
Web (non-visual): `apps/web/src/hooks/useDashboard.ts` (+ tes).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## A. Dashboard (`getDashboard`)
Backend membaca langsung lewat sqlc (read-only, query milik `dashboard.sql`; tidak mengimpor modul lain). Blok diisi **sesuai permission & modul**: `letters_in_new` (status `baru`, bila `letters_in:read`), `my_pending_dispositions` (jumlah + 3 teratas), `letters_out_pending_review` (bila `letters_out:review`), `my_pending_signatures` (dokumen giliran saya; bila `documents:sign`), `upcoming_schedules` (7 hari, modul masjid ON), `upcoming_kajian` (3 terdekat), `cash_balance` (hanya `kas:read`), `recent_activity` (10 audit terakhir, hanya `audit:read`). Blok yang tidak berhak = field tidak ada (bukan 0). Semua ber-`org_id`.

## B. Seed (`make seed`, idempoten; `make reset-db` mengulang dari nol)
Organisasi **Masjid Al-Hikmah** (slug `al-hikmah`, `short_name` `AHK`, modul masjid ON, `masjid_cash_public=true`, Ramadan 2027 dan 2026 terisi). Seed memakai **service/modul yang sama dengan produksi** (bukan INSERT mentah) untuk entitas bernomor/berstatus agar invarian terjaga.

| Data | Jumlah / isi |
|---|---|
| User (sandi `Password123!`) | `admin@`, `ketua@`, `sekretaris@`, `bendahara@`, `anggota@alhikmah.test`; gambar TTD PNG dihasilkan program untuk ketua, sekretaris, bendahara |
| Periode | 2 (2023–2025 nonaktif, 2026–2028 aktif) |
| Jabatan (periode aktif) | pohon ±12 (Ketua, Wakil, Sekretaris, Bendahara, Seksi Ibadah, Seksi Pendidikan, Seksi Humas, dst.) + penugasan |
| Anggota | 40 (nama Indonesia realistis), sebagian punya akun |
| Surat masuk | 8 (berbagai status), 4 disposisi (campuran status) |
| Template surat | 3 (Undangan, Pemberitahuan, Permohonan) |
| Surat keluar | 6: 1 draft, 1 review, 1 signing (menunggu TTD ke-2), 2 published (alur TTD penuh), 1 void |
| Dokumen | 4: 1 draft, 1 signing, 1 signed (2 TTD), 1 arsip non-PDF |
| Halaman situs | 3 (Tentang Kami, Program, Kontak) terbit |
| Jadwal imam & khatib | 30 hari ke depan, Jumat + 5 waktu tertentu (±45 slot), 1 swap bersejarah |
| Kajian | 8 (5 mendatang, 3 selesai dengan absensi), 2 berposter (PNG dihasilkan program) |
| Donatur | 12 (3 anonim) |
| Donasi | 30 received (3 bulan, termasuk periode Ramadan konfigurasi) + 4 pending + 2 rencana rutin |
| Transaksi kas | ±60 manual (termasuk `saldo_awal`) + yang berasal dari donasi |
| Notifikasi | beberapa belum dibaca per user |

Seed menulis ringkasan akun & URL di akhir output. `make reset-db` ≤ 60 detik.

## Hooks web (bagian non-visual dari fitur ini; milik tugas ini, bukan tugas `-ui`)
- File: `useDashboard` (satu hook; `refetchOnWindowFocus`; tanpa state global). Bentuk data mengikuti schema `getDashboard`; blok yang tidak berhak tidak ada di respons dan hook tidak boleh mengarangnya.

Aturan hook: tiap hook membungkus hook Orval dari `@/lib/api-generated` (hanya `src/hooks/*` yang boleh mengimpornya), menambah invalidasi kunci query terkait, toast sukses/gagal (`ApiError.detail`) bila mutasi, dan penamaan domain. Tanpa context/store global. Setiap hook punya tes Vitest + MSW (handler dari tipe Orval): kunci query, invalidasi setelah mutasi, penerjemahan parameter, jalur galat. Tugas `-ui` memakai hook ini apa adanya.

## Kriteria penerimaan
1. `make test-api`: `getDashboard` per role (blok tidak berhak = field tidak ada, bukan 0; tabel-driven 5 role × modul masjid ON/OFF), isolasi org, semua query ber-`org_id`; `TestRoutesMatchSpec` tidak lagi mengecualikan `dashboard`.
2. `make seed` idempoten (jalankan 2×: jumlah baris per tabel identik), `make reset-db` ≤ 60 detik, jumlah data per tabel sesuai tabel seed; entitas bernomor/berstatus dibuat lewat service (nomor surat keluar berurutan, 2 surat `published` benar-benar punya dokumen `signed`, kwitansi berurutan, saldo kas konsisten); ringkasan akun & URL dicetak di akhir output.
3. `make test-web`: tes `useDashboard` (MSW). `make verify` (tanpa e2e) hijau.

## Laporan akhir (diisi agent saat selesai)


- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti (perintah -> ringkasan hasil):
  1. `make test-api` (2x berturut-turut hijau, 28 paket ok): paket `dashboard` = tabel-driven 5 role x modul masjid ON/OFF (field tidak ada, bukan 0), isi blok (saldo kas, jendela 7 hari, 3 kajian, 10 aktivitas), `my_pending_signatures` hanya dokumen `signing` yang tiba giliran, `my_pending_dispositions` (pending+dibaca), 401 tanpa sesi, isolasi org; `TestRoutesMatchSpec` tidak lagi mengecualikan `dashboard` (`pendingTags` kosong). Semua query `dashboard.sql` memuat `org_id`.
  2. `make reset-db` ~19 dtk (batas 60); seed dijalankan 2x lagi: hitungan baris semua tabel (termasuk audit_logs, files, refresh_tokens) identik (diff 0). Hitungan: users 5, periods 2, positions 12, anggota 40, surat masuk 8 (3 baru/1 diproses/2 didisposisi/1 selesai/1 arsip), disposisi 4, templat 3, surat keluar 6 (draft/review/signing/2 published/void; nomor 001..004 berurutan, 2 published punya dokumen `signed` + `signed_file_id`), dokumen upload 4, public_pages 3, jadwal 45 + 1 swap, kajian 8 (2 poster, 3 selesai berabsensi), donatur 12 (3 anonim), donasi 30 received + 4 pending, 2 rencana, kas 61 manual (termasuk saldo_awal) + 30 dari donasi, notifikasi tiap user >= 3 belum dibaca. Ringkasan akun, URL, kode verifikasi dokumen, dan nomor surat terakhir dicetak di akhir `make seed`.
  3. `make test-web`: 42 file, 234 tes lulus; tes `useDashboard` (kunci Orval, tidak mengarang blok, refetch saat fokus, galat 403). `make check` hijau; `make generate-check` diff nol setelah commit (file generate baru `dashboard.sql.go` ikut dikomit). `make verify` penuh tidak dijalankan karena menyertakan e2e (14-qa); komponennya (check, spec-check, generate-check, test) dijalankan terpisah.
- Deviasi / keputusan konservatif yang diambil:
  - Seed memakai router yang sama dengan produksi lewat panggilan HTTP in-process (httptest) dari `cmd/seed`, bukan memanggil service satu per satu: invarian (nomor, audit, TTD, kas, kwitansi) terjaga otomatis. Klien login malas, sehingga seed ulang tanpa perubahan tidak menulis apa pun (tidak ada login/audit baru). Tiap blok dilewati bila tabelnya sudah terisi; seed yang gagal di tengah dipulihkan dengan `make reset-db`.
  - `my_pending_dispositions` bertipe integer di kontrak (bukan jumlah + 3 teratas); dihitung untuk semua role (endpoint `/dispositions/mine` berizin `authenticated`) dengan status `pending` dan `dibaca`.
  - `upcoming_schedules` dibatasi 20 baris dalam jendela 7 hari (status `scheduled`); `assignee_name` = nama anggota, atau nama bebas.
  - Nama akun bootstrap diganti nama realistis (ketua `H. Ahmad Fauzi`, dst.) dan ditautkan ke anggota 1-4; `short_name` organisasi `AHK` (dulu `MAH`), diterapkan juga pada DB lama lewat blok profil.
  - Donasi "periode Ramadan": 6 donasi diterima pada Ramadan 2026 (rentang terisi) karena Ramadan 2027 masih di masa depan; kas manual juga memuat transaksi Ramadan 2026. Dokumen non-PDF = .docx buatan program (dikirim bertipe `application/octet-stream` karena validator OpenAPI menolak tipe docx pada bagian multipart).
  - Sandi `Password123!` hanya untuk dev/QA; tidak ada kredensial produksi.
- Perubahan di luar Kepemilikan (file, alasan): `apps/api/internal/app/server/server_test.go` (kosongkan `pendingTags`: `dashboard` sudah diimplementasikan); `specs/tasks/13-be-dashboard-seed.md` (laporan ini); `apps/api/internal/db/gen/dashboard.sql.go` (hasil generate sqlc dari `dashboard.sql`).
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada.
- Perbaikan pasca-review 12-ui: guard `profile()` terbalik (hitungan `short_name <> 'AHK'` selalu 0 -> blok selalu dilewati; pengaturan org tetap default). Kini guard menghitung pelanggar (short_name/phone org, atau settings tanpa `masjid_cash_public`, `kop_lines`, logo, 2 rentang Ramadan) dan blok berjalan bila > 0. Bukti: `make reset-db` + restart api + `make seed` -> DB: masjid_cash_public=t, kop_lines 3 baris, logo terpasang, ramadan_ranges 2026 dan 2027, timezone Asia/Jakarta, phone/website terisi; `make seed` 2x lagi diff 0 semua tabel. Blok lain diaudit: guard memakai `empty()` (true bila 0 baris -> jalan) dan semua tabelnya terisi pada seed pertama (hitungan di atas).
