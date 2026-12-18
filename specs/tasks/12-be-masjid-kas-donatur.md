---
id: 12-be
executor: sonnet
butuh: [04, 05-core, 08-be, 11-be]
status: DONE
selesai: 2026-12-18
---
# 12-be — MASJID: KAS, DONATUR, DONASI, KWITANSI, LAPORAN — backend + hooks

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 04, 05-core, 08-be, 11-be (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md` (§7 pembatasan donasi anonim), `apps/api/internal/platform/README.md` (pdf, seq, worker, notify), tugas 03 (masjid_cash_transactions, masjid_donors, masjid_donations, masjid_donation_plans), tugas 02 (tag `kas`, `donors`)

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Backend: `apps/api/internal/modules/{kas,donors}/**` (kecuali `api/api.gen.go`), `packages/db/queries/{kas,donors}.sql`, `docs/samples/**` (sampel PDF), bagian "Dependensi modul yang diizinkan" di `platform/README.md`.
Web (non-visual): `apps/web/src/hooks/{useCash,useCashReports,useDonors,useDonations,useDonationPlans,usePublicCash}.ts` (+ tes), `apps/web/src/lib/download.ts`.

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

**Dependensi antar modul:** `donors` memanggil layanan `kas` untuk membuat transaksi kas di transaksi DB yang sama. `kas` mengekspor `kas.Service.CreateFromDonation(ctx, tx, in)`, `UpdateFromDonation`, `DeleteFromDonation` (tambahkan ke bagian "Dependensi modul yang diizinkan" di `platform/README.md`).

## Backend

### kas
- Uang: `amount` bigint Rupiah > 0. Kategori sesuai enum di 02 (`type=in` hanya kategori masuk; `out` hanya keluar → 422).
- `listCashTransactions`: urut kronologis `(occurred_on, created_at, id)`; **`balance_after` dihitung otomatis** dengan window function `SUM(CASE type WHEN 'in' THEN amount ELSE -amount END) OVER (PARTITION BY org_id ORDER BY occurred_on, created_at, id)` pada **seluruh** transaksi org lalu difilter/dipaginasi dengan CTE (saldo tetap benar pada halaman mana pun/filter apa pun). Sort default `-occurred_on` (tampilan terbaru dulu) tetap membawa `balance_after` kronologisnya. Filter `from,to,type,category,q`.
- `create/update/delete`: soft delete, wajib audit dengan `changes` (nilai lama→baru). Transaksi `source=donation` **tidak dapat diubah/dihapus langsung** (409 `INVALID_STATE`, `detail` menunjuk ke donasi). `attachment_file_id` opsional (foto nota; `purpose=cash_attachment`). Tanggal tidak boleh di masa depan > 1 hari.
- `getCashSummary`: `{balance, month_in, month_out, month_label}` (bulan lokal org).
- **Laporan** `getCashReport?period=daily|monthly|ramadan` (`date` | `month` | `year`): `{period, from, to, opening_balance, total_in, total_out, closing_balance, by_category_in[], by_category_out[], transactions[]}`. `opening_balance` = saldo sebelum `from`. `ramadan` memakai `ramadan_ranges` untuk `year` (404 `NOT_FOUND` dengan `detail` jelas bila tahun tidak dikonfigurasi). Invarian: `opening + in − out = closing` (diuji).
- **PDF** `downloadCashReportPdf` (parameter sama): kop surat org (`LetterLayout`), judul & periode, ringkasan saldo, tabel transaksi (A4, tabel membelah halaman dengan benar & header berulang), rekap per kategori, blok tanda tangan **Ketua** dan **Bendahara** di akhir: nama user aktif ber-role `ketua`/`bendahara` (jika lebih dari satu, ambil yang paling awal dibuat), gambar tanda tangan bila ada (kosong → garis tanda tangan), tempat/tanggal cetak dalam zona org. Nama berkas `laporan-kas-{period}-{label}.pdf`.
- **Publik** `getPublicCashReport` (hanya `masjid_cash_public=true`, selain itu 404): `?month=YYYY-MM` → ringkasan (saldo awal/akhir, total, per kategori) + daftar transaksi **tanpa** lampiran dan tanpa nama donatur (deskripsi donasi diseragamkan "Donasi"/"Hamba Allah").

### donors
- `masjid_donors` CRUD (`name`, kontak, `is_anonymous` default per donatur, `notes`; `q` trigram). Hapus donatur hanya jika tanpa donasi `pending` (409).
- **Privasi**: `is_anonymous` pada donasi (default dari donatur, dapat ditimpa). Untuk role selain `super_admin|ketua|bendahara` — dan di semua output publik — nama ditampilkan **"Hamba Allah"** dan kontak dikosongkan; dilakukan di server (serializer terpusat `maskDonation`), diuji. Kwitansi PDF memakai nama asli.
- `createDonation`: bila `status=received` (default saat input manual dengan `received_on`): **dalam satu transaksi** buat transaksi kas (`type=in`, `category` dipetakan dari `purpose`: infaq/sedekah→`donasi`, zakat→`zakat`, wakaf→`wakaf`, pembangunan→`donasi`, lainnya→`lainnya`; `source=donation`, `donation_id`), buat nomor kwitansi `KW/{NOMOR:4}/{BULAN_ROMAWI}/{TAHUN}` lewat `seq.Next(scope_key='receipt', period_key=tahun)` (tetap, tidak ikut setting surat), isi `cash_transaction_id`, `receipt_no`. `status=pending` tidak membuat kas/kwitansi. `confirmDonation` (`pending→received`, `received_on` default hari ini) melakukan hal yang sama; `cancelDonation` (hanya pending). `updateDonation` pada donasi `received` menyinkronkan transaksi kas (jumlah/tanggal/kategori) di transaksi yang sama; `deleteDonation` soft delete donasi **dan** transaksi kas terkait (audit keduanya); nomor kwitansi tidak dipakai ulang.
- `downloadDonationReceipt` (hanya `received`): PDF A5 landscape dengan kop, nomor, nama donatur (asli), jumlah (angka + **terbilang** bahasa Indonesia — implementasikan `terbilang(int64)` dengan test tabel hingga triliunan), tujuan, tanggal, nama & tanda tangan Bendahara (gambar bila ada), catatan "Jazakumullah khairan".
- **Donasi rutin** `masjid_donation_plans` CRUD (`donor_id, amount, frequency weekly|monthly, day_of_week|day_of_month 1–28, start_on, end_on?, purpose, is_active`). **Job** `donation-plans` (`Every: 1h`, memakai `platform/worker` dari 11): untuk tiap plan aktif, buat donasi `pending` dengan `due_on` yang jatuh ≤ hari ini (zona org) dan belum ada (`unique(plan_id, due_on)` menjamin idempoten), memulai dari `last_generated_on`/`start_on` dan tidak membuat lebih dari 12 tertunda sekaligus; update `last_generated_on`; notifikasi ke semua user `bendahara` ("N donasi rutin menunggu konfirmasi", digabung per run).
- `listDonations` (`status, donor_id, from, to, q, purpose`), RBAC `donors:read` (Ketua melihat tanpa menulis).

## Hooks web (bagian non-visual dari fitur ini; milik tugas ini, bukan tugas `-ui`)
- File: `useCash`, `useCashReports`, `useDonors`, `useDonations`, `useDonationPlans`, `usePublicCash`.
- `src/lib/download.ts`: `downloadBlob(blob, filename)` dan `shareFileOrDownload(blob, filename, mime)` (memakai `navigator.share({files})` bila `canShare`, jika tidak unduh biasa). Hook `useDownloadCashReportPdf`/`useDownloadDonationReceipt` memanggil endpoint PDF sebagai blob lalu memakai helper ini.
- Hook daftar kas membawa `balance_after` apa adanya dari server (tidak menghitung ulang di klien).

Aturan hook: tiap hook membungkus hook Orval dari `@/lib/api-generated` (hanya `src/hooks/*` yang boleh mengimpornya), menambah invalidasi kunci query terkait, toast sukses/gagal (`ApiError.detail`) bila mutasi, dan penamaan domain. Tanpa context/store global. Setiap hook punya tes Vitest + MSW (handler dari tipe Orval): kunci query, invalidasi setelah mutasi, penerjemahan parameter, jalur galat. Tugas `-ui` memakai hook ini apa adanya.

## Kriteria penerimaan
1. `make test-api`: saldo berjalan benar pada filter/halaman acak (bandingkan dengan penghitungan referensi di test dengan 200 transaksi acak); invarian laporan; donasi received → kas + kwitansi atomik (injeksi kegagalan pada pembuatan kas → donasi ikut batal; nomor kwitansi tidak bolong); konkurensi 30 donasi paralel → kwitansi unik & kontigu; update/delete donasi menyinkronkan kas; transaksi sumber donasi tak bisa diubah langsung; masking "Hamba Allah" untuk `sekretaris`/`anggota`/publik dan nama asli untuk `bendahara`/`ketua`/`super_admin` (tabel-driven, termasuk pada daftar kas publik); worker donasi rutin idempoten (jalankan 3×, jam palsu) dan tidak lebih dari 12 pending; laporan harian/bulanan/ramadan (Ramadan tanpa konfigurasi → 404); PDF laporan & kwitansi valid (`%PDF-`, teks Rupiah/terbilang hadir, blok TTD Ketua+Bendahara ada) — uji dengan ekstraksi teks pdfcpu; `terbilang` tabel-driven; modul OFF → 404; RBAC per role (Sekretaris tanpa akses kas); isolasi org; `TestRoutesMatchSpec` tidak lagi mengecualikan `kas`, `donors`.
2. `make test-web`: tes hook (MSW) dan `lib/download.ts` (mock `navigator.share`).
3. `make verify` (tanpa e2e) hijau.
4. Sampel PDF laporan bulanan & kwitansi disimpan di `docs/samples/` (hasil skrip) dan dicek visual (render halaman 1 lewat `pdftoppm` di container tools, atau jelaskan bila tidak tersedia).

## Laporan akhir (diisi agent saat selesai)

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti (perintah -> ringkasan hasil):
  1. `make test-api` (2x berturut-turut, hijau; juga lewat `make test`) -> paket `kas` (saldo berjalan vs referensi 200 transaksi acak pada banyak halaman/filter/sort; 40 tulis paralel; invarian laporan harian/bulanan/Ramadan + 404 Ramadan tanpa konfigurasi; laporan publik; PDF laporan 90 baris >1 halaman) dan `donors` (injeksi kegagalan via trigger -> donasi/kas/nomor ikut rollback tanpa nomor bolong; 30 donasi paralel -> KW 0001..0030 unik kontigu; sinkron update/hapus kas; kas sumber donasi 409; masking tabel-driven per peran + kas publik; job donasi rutin 3x idempoten, maks 12 pending, jam palsu zona org; terbilang tabel hingga triliunan; kwitansi PDF; RBAC, isolasi org, modul OFF); `TestRoutesMatchSpec` tidak lagi mengecualikan `kas`/`donors`.
  2. `make test-web` (bagian `make test`): 41 file, 231 tes lulus, termasuk 6 file tes hook baru + `lib/download.test.ts` (mock `navigator.share`).
  3. `make check` (aturan + tasks-check + lint + typecheck) hijau; `make generate-check` diff nol (setelah commit).
  4. Sampel: `docs/samples/laporan-kas-bulanan.pdf` (4 halaman) dan `kwitansi-donasi.pdf` (A5 landscape) dibuat ulang dengan `SAMPLES_DIR=/workspace/docs/samples go test ./internal/modules/kas ./internal/modules/donors -run "ReportHTMLAndPDF|ReceiptUses"` (di container api); halaman 1 dirender `pdftoppm` (container tools) dan dilihat: kop, ringkasan, tabel, nomor, terbilang, TTD tampak benar.
- Deviasi / keputusan konservatif yang diambil:
  - Kontrak (02) menang atas teks tugas: `CashSummary.month` ("YYYY-MM", bukan `month_label`); `CashReport.by_category` satu larik bertipe in/out; laporan publik menerima `period` opsional (default bulanan bulan berjalan).
  - Verifikasi teks PDF: font Chromium tersubset sehingga ekstraksi isi pdfcpu hanya memberi glyph id; dipakai (a) pemeriksaan HTML yang dirender (nama, Rp, terbilang, blok TTD Ketua+Bendahara) dan (b) peta ToUnicode font tertanam di PDF, plus `pdftotext` manual pada sampel.
  - PDF dirender on-demand (tidak disimpan sebagai berkas `receipt`); nomor kwitansi tersimpan di donasi. Tempat cetak tidak ada di data org, jadi tertulis "Dicetak pada {tanggal}, {jam zona org}".
  - Nama donatur pada donasi adalah snapshot saat dibuat (`donor_name`); deskripsi kas donasi "Donasi {tujuan} dari {nama|Hamba Allah}" (anonim tak menyimpan nama); publik: "Donasi dari Hamba Allah". Donasi anonim juga menyamarkan `donor_id` untuk peran tanpa hak (sekretaris/anggota sebenarnya sudah 403 di RBAC; masker tetap diuji sebagai fungsi).
  - `received_on` pada update donasi pending ditolak 422 (gunakan konfirmasi); `attachment_file_id: null` pada PATCH kas berarti tidak diubah (tipe hasil generate tak membedakan null/hilang).
  - Saldo konsisten: semua tulis kas diserialkan dengan `pg_advisory_xact_lock` per org dan `created_at = clock_timestamp()`; laporan dibaca dalam satu snapshot repeatable-read.
  - Rencana donasi: batas 12 dihitung atas total donasi pending per rencana; job `donors.plans` per jam, satu notifikasi per bendahara per run.
- Perubahan di luar Kepemilikan (file, alasan): `apps/api/cmd/server/main.go` (mendaftarkan job `donors.PlansJob`); `apps/api/internal/app/server/server_test.go` (hapus `kas`, `donors` dari `pendingTags`); `packages/db/queries/{kas,donors}.sql` hasil generate `internal/db/gen/{kas,donors}.sql.go`; `apps/api/internal/modules/{kas,donors}/module.go` (stub diisi).
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada.
