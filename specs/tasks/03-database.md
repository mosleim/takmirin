---
id: 03
executor: sonnet
butuh: [01]
status: DONE
selesai: 2026-12-18
---
# 03 — DATABASE (migrasi + sqlc + model data)

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 01 (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`. Bagian "Model data" juga menjadi acuan nama field untuk tugas `02`.

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`packages/db/migrations/**`, `packages/db/sqlc.yaml`, `packages/db/queries/health.sql`, `apps/api/internal/db/gen/**` (hasil), test migrasi di `apps/api/internal/db/migrations_test.go`. Agent modul menambah `packages/db/queries/<tag>.sql` sendiri; **03 tidak menulis query domain**.

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Aturan umum
- PK `uuid default gen_random_uuid()`. Waktu `timestamptz`. Uang `bigint` (Rupiah) dengan `check (amount > 0)`.
- Semua tabel punya `org_id uuid not null references organizations(id)` kecuali `organizations`. Semua tabel punya `created_at`, `updated_at` (trigger `set_updated_at()`), dan `deleted_at` kecuali daftar di `scripts/rules-no-deleted-at.txt` (01). Tabel yang disebut "tanpa updated_at" tidak memakainya.
- Unique yang melibatkan data yang bisa di-soft-delete memakai **partial unique index** `where deleted_at is null`.
- Enum memakai `text` + `check (... in (...))` (bukan tipe enum PG) agar migrasi mudah.
- Setiap migrasi punya `.up.sql` dan `.down.sql` yang benar-benar membalik. Satu file per kelompok domain (daftar di bawah).
- Index: setiap FK, `(org_id, ...)` untuk kolom filter umum, GIN trigram (`pg_trgm`) untuk pencarian `q` pada nama/perihal/pengirim.
- sqlc: engine `postgresql`, `sql_package: pgx/v5`, schema = folder migrasi, queries = `packages/db/queries`, keluaran `apps/api/internal/db/gen` (paket `db`), override: `uuid → github.com/google/uuid.UUID`, `timestamptz → time.Time` (nullable → `*time.Time`), `emit_pointers_for_null_types: true`, `emit_json_tags: false`, `emit_empty_slices: true`. **Konvensi nama query:** `<Tag><Aksi>` (mis. `MembersList`, `LettersOutApprove`).

## Urutan migrasi
| No | Nama | Isi |
|---|---|---|
| 000001 | `base` | ekstensi (`citext, pgcrypto, btree_gist, pg_trgm`), fungsi `set_updated_at()`, `prevent_modification()` |
| 000002 | `core_org_users` | organizations, organization_settings, users, refresh_tokens, files |
| 000003 | `structure_members` | periods, positions, members, position_assignments |
| 000004 | `letters_in` | letters_in, letter_in_attachments, dispositions |
| 000005 | `documents_audit` | documents, document_signatures, audit_logs, trigger kunci dokumen |
| 000006 | `letters_out` | letter_templates, letters_out, letter_number_counters |
| 000007 | `site_notifications` | public_pages, notifications, push_subscriptions |
| 000008 | `masjid_schedule_kajian` | masjid_schedules, masjid_schedule_changes, masjid_kajian, masjid_kajian_materials |
| 000009 | `masjid_cash_donors` | masjid_donors, masjid_donation_plans, masjid_donations, masjid_cash_transactions |

## Model data

### organizations *(tanpa org_id)*
`id, name, short_name` (dipakai token `{ORG}`), `slug` (unique, `^[a-z0-9-]{3,40}$`), `kind` (`masjid`|`umum`), `address, phone, email, website, created_at, updated_at, deleted_at`.

### organization_settings *(org_id = PK, tanpa deleted_at)*
`org_id, timezone` (default `Asia/Jakarta`), `logo_file_id → files`, `kop_lines text[]` (baris kop, maks 5), `kop_show_logo bool default true`, `letter_number_format text default '{NOMOR:3}/{KODE}/{ORG}/{BULAN_ROMAWI}/{TAHUN}'`, `letter_number_scope` (`global`|`per_code`, default `global`), `letter_number_reset` (`yearly`|`monthly`|`never`, default `yearly`), `enabled_modules text[] default '{}'`, `ramadan_ranges jsonb default '[]'` (`[{"year":2027,"start":"2027-02-08","end":"2027-03-09"}]`), `masjid_cash_public bool default false`, `public_site_enabled bool default true`, `updated_at`.

### users
`id, org_id, email citext, password_hash, full_name, role` (`super_admin|ketua|sekretaris|bendahara|anggota`), `member_id → members null, is_active bool default true, signature_file_id → files null, last_login_at, created_at, updated_at, deleted_at`. Unique `(org_id, email)` where not deleted.

### refresh_tokens *(tanpa deleted_at)*
`id, org_id, user_id, family_id uuid, token_hash text unique, expires_at, revoked_at null, replaced_by uuid null, user_agent, ip inet null, created_at`. Index `(user_id)`, `(family_id)`.

### files
`id, org_id, storage_key text unique, original_name, mime_type, size_bytes bigint, sha256 text, purpose` (`logo|member_photo|letter_attachment|document|document_signed|letter_pdf|signature|poster|kajian_material|cash_attachment|import_csv|receipt`), `is_public bool default false, created_by → users null, created_at, deleted_at`.

### periods
`id, org_id, name, start_date, end_date, is_active bool default false`, check `end_date >= start_date`. Partial unique `(org_id) where is_active and deleted_at is null`.

### positions
`id, org_id, period_id → periods, parent_id → positions null, title, description, sort_order int default 0`. Check tidak self-parent (siklus dicegah di service). Index `(period_id, parent_id)`.

### members
`id, org_id, member_no text null, full_name, gender` (`L|P` null), `birth_date null, phone, email, address, join_date null, status` (`active|inactive`), `photo_file_id → files null, notes`. Unique `(org_id, member_no)` where `member_no is not null and deleted_at is null`. Trigram index pada `full_name`.

### position_assignments
`id, org_id, position_id, member_id, start_date, end_date null, created_at, updated_at, deleted_at`. Unique `(position_id, member_id)` where `deleted_at is null and end_date is null`.

### letters_in
`id, org_id, agenda_no text` (mis. `SM-2026-0001`), `letter_number` (dari pengirim), `sender, subject, letter_date, received_date, category` (`undangan|permohonan|pemberitahuan|edaran|lainnya`), `summary, status` (`baru|diproses|didisposisi|selesai|arsip`), `created_by`. Unique `(org_id, agenda_no)`. Trigram pada `subject, sender`.
**letter_in_attachments** *(tanpa deleted_at)*: `letter_in_id, file_id, org_id, created_at` PK `(letter_in_id,file_id)`.
**dispositions**: `id, org_id, letter_in_id, from_user_id, to_user_id, instruction, priority` (`biasa|segera|penting`), `due_date null, status` (`pending|dibaca|selesai`), `completed_at null, note`.

### documents
`id, org_id, title, category` (`umum|keputusan|laporan|kontrak|lainnya`), `kind` (`upload|letter_out`), `source_letter_out_id null, file_id → files, file_sha256, status` (`draft|signing|signed|declined`), `locked_at null, signed_file_id → files null, signed_sha256 null, verify_code text unique` (12 karakter base32 acak, dibuat saat insert), `completed_at null, declined_reason null, created_by`.
**Trigger** `documents_lock_guard`: bila `OLD.locked_at is not null`, tolak (RAISE) perubahan `file_id`, `file_sha256`, `title`, `verify_code`; tolak `DELETE`/set `deleted_at`.
**document_signatures** *(tanpa deleted_at)*: `id, org_id, document_id, signer_user_id, step_order int, status` (`pending|signed|declined`), `signed_at null, decline_reason null, doc_sha256 null, signature_file_id null, ip inet null, user_agent null, created_at, updated_at`. Unique `(document_id, step_order)` dan `(document_id, signer_user_id)`.

### audit_logs *(tanpa deleted_at, tanpa updated_at, append-only)*
`id uuid, org_id, actor_user_id null, actor_name text, action` (`create|update|delete|login|logout|sign|decline|approve|reject|void|publish|activate|import|export|swap|confirm|cancel|other`), `entity_type text, entity_id uuid null, summary text, changes jsonb null, ip inet null, user_agent text null, request_id text null, created_at`. Trigger `prevent_modification()` menolak UPDATE/DELETE. Index `(org_id, created_at desc)`, `(org_id, entity_type, entity_id)`.

### letter_templates
`id, org_id, name, code` (kode surat default, mis. `UM`), `subject_default, body_html, is_active bool default true`.

### letters_out
`id, org_id, template_id null, code` (token `{KODE}`), `recipient, subject, body_html, letter_date date, status` (`draft|review|signing|published|void`), `review_note null, signer_ids uuid[] not null` (urut), `number_seq int null, number_text text null, number_scope_key text null, number_period_key text null, document_id → documents null, created_by, submitted_at, approved_at, published_at, voided_at, void_reason, created_at, updated_at, deleted_at`. Unique `(org_id, number_text)` where `number_text is not null` (tidak bergantung deleted_at — nomor tidak pernah dipakai ulang).
**letter_number_counters** *(tanpa deleted_at)*: `org_id, scope_key text, period_key text, last_value int not null default 0, updated_at`, PK `(org_id, scope_key, period_key)`. `scope_key` contoh: `letters_out`, `letters_out:UM`, `letters_in`, `receipt`. `period_key` contoh: `2026`, `2026-12`, `all`.

### public_pages
`id, org_id, slug, title, content_md, is_published bool, show_in_nav bool, sort_order, published_at null, created_by`. Unique `(org_id, slug)` where not deleted. Slug cadangan yang ditolak service: `jadwal, kajian, laporan-kas, struktur, verifikasi`.

### notifications *(tanpa deleted_at)*
`id, org_id, user_id, type text, title, body, link text null, read_at null, created_at`. Index `(user_id, read_at, created_at desc)`.
### push_subscriptions
`id, org_id, user_id, endpoint text unique, p256dh, auth, user_agent, created_at, updated_at, deleted_at`.

### masjid_schedules
`id, org_id, starts_at timestamptz, ends_at timestamptz, kind` (`imam|khatib`), `prayer` (`subuh|dzuhur|ashar|maghrib|isya|jumat|tarawih|idul_fitri|idul_adha|lainnya`), `member_id → members null, assignee_name text null` (petugas luar; check salah satu terisi), `topic null, notes, status` (`scheduled|cancelled`), `h1_notified_at null`. Unique partial `(org_id, starts_at, kind, prayer)` where `deleted_at is null and status <> 'cancelled'` (satu slot satu petugas per jenis).
**masjid_schedule_changes** *(tanpa deleted_at)*: `id, org_id, schedule_id, from_member_id null, from_name null, to_member_id null, to_name null, reason, changed_by, created_at`.
Aturan bentrok (service, bukan constraint): satu `member_id` tidak boleh punya dua jadwal **dengan `prayer` berbeda** yang rentang waktunya beririsan; imam+khatib orang sama pada `prayer` yang sama diizinkan. Dicek dalam transaksi dengan `pg_advisory_xact_lock(hashtext(org_id::text || date))`.

### masjid_kajian
`id, org_id, title, speaker_name, speaker_member_id null, category text, starts_at, ends_at null, location, description, poster_file_id null, status` (`scheduled|done|cancelled`), `attendance_count int null, attendance_notes null`.
**masjid_kajian_materials** *(tanpa deleted_at)*: `kajian_id, file_id, title, org_id, created_at`, PK `(kajian_id, file_id)`.

### masjid_donors
`id, org_id, name, phone, email, address, is_anonymous bool default false, notes`.
### masjid_donation_plans
`id, org_id, donor_id, amount bigint, frequency` (`weekly|monthly`), `day_of_week int null` (0–6), `day_of_month int null` (1–28), `start_on date, end_on date null, purpose, is_active bool default true, last_generated_on date null`.
### masjid_donations
`id, org_id, donor_id null, donor_name text` (snapshot; dipakai bila donor tidak terdaftar), `amount bigint, status` (`pending|received|cancelled`), `received_on date null, due_on date null, method` (`tunai|transfer|qris`), `purpose` (`infaq|sedekah|zakat|wakaf|pembangunan|lainnya`), `is_anonymous bool default false, receipt_no text null, plan_id null, cash_transaction_id null, note`. Unique `(org_id, receipt_no)` where not null. Unique `(plan_id, due_on)` where `plan_id is not null` (idempotensi worker).
### masjid_cash_transactions
`id, org_id, occurred_on date, type` (`in|out`), `category text` (lihat enum di 02), `amount bigint check (amount > 0), description, source` (`manual|donation`), `donation_id null, attachment_file_id null, created_by`. Index `(org_id, occurred_on, created_at, id)` untuk saldo berjalan.

## Kriteria penerimaan
1. `make migrate` dari DB kosong sukses; `make migrate-down` berulang sampai 0 sukses; `make migrate` lagi sukses (uji siklus up/down/up otomatis di `migrations_test.go` pada DB test).
2. `sqlc generate` sukses dengan satu query `HealthPing` (`SELECT 1`) dan seluruh schema terbaca; `make generate-check` hijau.
3. Test integrasi (di `migrations_test.go`) membuktikan: (a) update/delete `audit_logs` ditolak; (b) dokumen berkunci menolak ubah `file_sha256` dan delete; (c) unique partial `periods` aktif ganda ditolak; (d) unique `letters_out.number_text` ditolak ganda; (e) `masjid_donations (plan_id, due_on)` ganda ditolak; (f) check `amount > 0` menolak 0.
4. `scripts/check-rules.sh` aturan #6 lulus terhadap semua migrasi.
5. Setiap tabel pada "Model data" ada dengan kolom persis seperti ditulis (cek lewat `\d` atau query `information_schema`; satu test tabel-driven memverifikasi nama kolom wajib).

## Laporan akhir (diisi agent saat selesai)

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti:
  1. `make migrate` (DB kosong) -> 9/u sukses; `make migrate-down` x9 -> 9/d sukses; `make migrate` lagi sukses. Otomatis: `TestMigrationsUpDownUp` (DB scratch, up/down/up, tabel+fungsi 0 setelah down) PASS.
  2. `sqlc generate` sukses (query `HealthPing`, seluruh schema terbaca di models.go); `make generate-check` -> "ok (diff nol)".
  3. `TestMigrationConstraints` PASS: audit_logs update/delete ditolak; dokumen terkunci menolak ubah file_sha256/delete/set deleted_at; periods aktif ganda 23505; letters_out.number_text ganda 23505 (juga setelah soft-delete); donations (plan_id,due_on) ganda 23505; amount=0 -> 23514 (donasi & kas).
  4. `make check-rules` -> "check-rules: ok".
  5. `TestMigrationColumns` (tabel-driven, 30 tabel, kolom persis sama, tanpa tabel lebih) PASS. `make test-api` hijau.
- Deviasi / keputusan konservatif yang diambil:
  - Test migrasi memakai DB scratch (`CREATE DATABASE takmirin_mig_<ts>` dari TEST_DATABASE_URL) dan menjalankan berkas .sql langsung (tanpa dependensi golang-migrate) agar siklus down tidak mengganggu `takmirin_test`.
  - `down` 000001 tidak men-drop ekstensi (dipakai bersama db-init).
  - Tambahan di luar spek: fungsi `gen_verify_code()` (default `documents.verify_code`, 12 char base32), `documents_lock_guard()`, check kecil (slug, `ends_at >= starts_at`, `day_of_week 0-6`, `day_of_month 1-28`, `attendance_count >= 0`, `size_bytes >= 0`, `kop_lines <= 5`), index trigram tambahan (letters_out, documents, kajian, donors).
  - Kolom teks opsional diberi default `''`/NOT NULL kecuali yang spek tulis `null`; tidak ada trigger TRUNCATE di audit_logs (agar pembersihan tes tidak terhalang).
  - Trigger lock guard tidak melarang mengubah `locked_at` itu sendiri (hanya yang disebut spek).
  - sqlc: `emit_json_tags: false` (sebelumnya true di skeleton 01), override uuid/timestamptz sesuai spek; query skeleton `Ping` diganti `HealthPing` (tidak ada pemakai Go).
- Perubahan di luar Kepemilikan (file, alasan): tidak ada. (Komit hanya path milik 03.)
- Yang gagal / belum selesai: -
