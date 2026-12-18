---
id: 04
executor: sonnet
butuh: [01, 02, 03]
status: DONE
selesai: 2026-12-18
---
# 04 — BACKEND CORE (platform + auth, users, organization, files)

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 01, 02, 03 (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md` §2, §5, §7

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/api/internal/platform/**` (kecuali `worker`, `push` → milik `11-be`), `apps/api/internal/app/**`, `apps/api/cmd/server/**`, `apps/api/internal/modules/{auth,users,organization,files}/**`, `packages/db/queries/{auth,users,organization,files}.sql`, `apps/api/internal/platform/testutil/**`, `apps/api/cmd/seed/**` (seed **bootstrap** idempoten: organisasi `Masjid Al-Hikmah` slug `al-hikmah` kind `masjid` dengan `enabled_modules={masjid}`, pengaturan default, dan 5 user `admin@`, `ketua@`, `sekretaris@`, `bendahara@`, `anggota@alhikmah.test`, sandi `Password123!`; `13-be` memperluasnya).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Tujuan
Membangun semua infrastruktur bersama yang dipakai modul lain, dan empat modul fondasi. Setelah ini, modul domain cukup menulis `handler/service/repository` tanpa memikirkan auth, RBAC, audit, file, PDF, penomoran, atau notifikasi.

## A. Platform (urutan pengerjaan disarankan)

1. **`platform/httpx`** (lanjutan 01): `Fail(w,r,err)` memetakan `*AppError` / error validasi / `pgx.ErrNoRows` (→404) / pelanggaran unique (`23505` → 409 `CONFLICT`) / lainnya (500 `INTERNAL`, log detail, jangan bocorkan). Helper `Decode` tidak diperlukan (validasi dari OpenAPI) — handler memakai body hasil generate.
2. **`platform/auth`**: `Hash/Verify` password Argon2id (parameter: m=64MiB,t=3,p=2), JWT HS256 (klaim `sub, org, role, iat, exp, jti`), pembuat/penghapus cookie sesuai overview §5, `Claims` di `context` (`auth.FromContext(ctx)`; mengembalikan `UserID, OrgID, Role`), generator token refresh (32 byte acak, base64url; simpan SHA-256), middleware `Authenticate` (membaca cookie, memverifikasi, menaruh claims; tidak memanggil DB), middleware `CSRF` (double-submit, `subtle.ConstantTimeCompare`), rate limiter login in-memory (5/menit per IP+email, `RATE_LIMITED`).
3. **`platform/rbac`**: `matrix.go` (peta role→permission persis overview §7), `Can(role, perm)`, middleware global `Authorize(spec)`: untuk tiap request cari operasi di spec ter-embed (kin-openapi router), baca `x-permission` dan `x-module`; `public` → lewati auth; `authenticated` → wajib claims; permission → wajib `Can`; `x-module` → panggil `modules.Enabled(ctx, orgID, key)` (cache 30 detik per org; invalidasi saat `setModuleEnabled`) dan balas 404 `MODULE_DISABLED` bila mati. Operasi tidak ditemukan di spec → 404. Urutan middleware: requestID → logger → recover → CSRF → Authenticate → Authorize → OpenAPI validator → handler.
4. **`platform/audit`**: `Record(ctx, tx pgx.Tx, e Entry) error` (Entry: Action, EntityType, EntityID, Summary, Changes map). Mengisi actor/ip/user-agent/request-id dari context. Helper `Diff(old,new)` untuk `changes`.
5. **`platform/storage`**: `Store` interface (`Put(ctx, key, r) (size, sha256, err)`, `Open`, `Delete`) + implementasi disk di `STORAGE_DIR`; kunci `{org}/{yyyy}/{uuid}`; cegah path traversal. Service `files.Service` (di modul files) mengelola tabel `files`.
6. **`platform/sanitize`**: bluemonday untuk HTML surat (allowlist: `p br strong em u s ul ol li h1-h4 blockquote table thead tbody tr th td span[style=text-align] hr`; style hanya `text-align`) dan untuk Markdown halaman situs (setelah render, jika dirender server; default: simpan Markdown mentah, klien merender dengan rehype-sanitize).
7. **`platform/seq`**: `Next(ctx, tx, orgID, scopeKey, periodKey) (int, error)` memakai `INSERT ... ON CONFLICT (org_id,scope_key,period_key) DO UPDATE SET last_value = letter_number_counters.last_value + 1 RETURNING last_value` (atomic; lock baris bertahan sampai commit). `FormatNumber(format string, seq int, ctx NumberCtx) (string, error)` dengan token `{NOMOR}`, `{NOMOR:N}` (zero-pad), `{KODE}`, `{ORG}`, `{BULAN_ROMAWI}`, `{BULAN}`, `{TAHUN}`; format wajib memuat `{NOMOR}`; token tak dikenal → error. `PeriodKey(reset, t)` & `ScopeKey(scope, base, code)`. Test konkurensi: 100 goroutine × `Next` → nilai unik 1..100 tanpa celah.
8. **`platform/pdf`**: `Renderer` (chromedp; semaphore maks 2 render bersamaan; timeout 20 dtk; flag `--no-sandbox --disable-gpu --headless=new`; `CHROME_BIN`), `HTMLToPDF(ctx, html string, opts{PageSize "A4"|"A5", Landscape, Margins, Footer})`, `Merge(ctx, files ...io.Reader) ([]byte)` via pdfcpu, `QRPNG(text string, size int) []byte`, `LetterLayout(org OrgInfo, kopLines []string, logo []byte, bodyHTML string) string` (kop surat: logo kiri, baris kop tengah, garis ganda bawah; font `Liberation Serif` 12pt; margin 2,5 cm), `Watermark(html, text)`. Satu test memverifikasi PDF valid (`%PDF-`, jumlah halaman via pdfcpu) dan bahwa teks Indonesia (aksara latin + "Rp") dirender.
9. **`platform/notify`**: `Create(ctx, tx, n Notification) error` (insert ke `notifications`); `Push` belum ada (11 menambah pengiriman push lewat hook `notify.OnCreate`, tinggalkan variabel hook).
10. **`platform/modules`**: registry kunci modul (`masjid`) + `Enabled()` + `Catalog()` (key, name, description).
11. **`platform/testutil`**: `NewTestEnv(t)` (pool ke DB test, bersihkan tabel per test lewat transaksi/truncate terkontrol, spec, router lengkap dengan middleware sebenarnya), `CreateOrg`, `CreateUser(role)`, `Client` HTTP test yang mengelola cookie + CSRF (`Login`, `Do`, `GET/POST...`), `AssertProblem(t, resp, status, code)`.
12. **Penegakan spek vs router**: test `TestRoutesMatchSpec` — setiap rute chi yang ter-mount ada di spec dan sebaliknya semua operasi spec punya handler (operasi milik modul yang belum diimplementasikan dikecualikan lewat daftar `pendingTags` di test, yang diperkecil tiap agent; handler stub mengembalikan 501 `INTERNAL`—ubah ke `NOT_IMPLEMENTED` 501 di `httpx` untuk ini). `TestEveryOperationHasPermission`. `TestRBACMatrixMatchesWeb` (membaca `apps/web/src/lib/permissions.ts` setelah 05; sebelum itu `t.Skip` dengan pesan jelas — 05 menghapus skip).

## B. Modul

### auth
Implementasi `getCsrf, login, refreshSession, logout, getMe, changePassword`.
- `login`: cari user (`is_active`, org aktif) → verifikasi → buat family baru → set 3 cookie → audit `login`. Pesan gagal seragam (jangan bedakan email/password). Update `last_login_at`.
- `refreshSession`: hash token → cari; bila `revoked_at` terisi (reuse) → revoke seluruh family + audit + 401; bila valid → tandai revoked + buat token baru satu family (`replaced_by`) → cookie baru + `csrf_token` baru. Kadaluarsa → 401.
- `logout`: revoke family, hapus cookie, audit.
- `getMe`: `Me` = user (tanpa rahasia) + `permissions` dari matriks + `org` + `enabled_modules`.
- `changePassword`: verifikasi sandi lama, min 8 karakter, revoke semua refresh token user lain kecuali family sekarang.

### users
CRUD user org (soft delete; tidak boleh menghapus/menonaktifkan diri sendiri atau super_admin terakhir → 409 `INVALID_STATE`). Menonaktifkan user me-revoke semua refresh token. `resetUserPassword` membuat sandi acak 12 karakter, mengembalikannya sekali, revoke token. `updateMyProfile` hanya `full_name`. Audit semua tulis.

### organization
`getOrganization/updateOrganization`, `uploadOrganizationLogo` (gambar ≤ 1 MB, png/jpg/webp, di-resize maks 512 px lewat `imaging`, `purpose=logo`, `is_public=true`), `get/updateOrganizationSettings` (validasi: `kop_lines` ≤ 5 baris × 120 karakter; `letter_number_format` divalidasi `seq.FormatNumber` dengan contoh; `timezone` harus valid `time/tzdata`; `ramadan_ranges` tanggal valid & `start<=end`), `previewLetterNumbering` (body `{format, scope, reset, code}` → `{example, next_number}` tanpa menaikkan counter), `listModules` (katalog + `enabled`), `setModuleEnabled` (hanya key yang ada di katalog; invalidasi cache; audit). Dokumen/`org` mengembalikan `logo_url` = `/api/v1/public/files/{id}`.

### files
`uploadFile` (multipart: `file`, `purpose`). Tabel allowlist per purpose → mime, ukuran maks, permission yang disyaratkan (mis. `signature`: `documents:sign`, png ≤ 300 KB; `member_photo`: `members:write`; `letter_attachment`: `letters_in:write`; `document`: `documents:write` pdf ≤ 20 MB; `poster`: `kajian:write`; `cash_attachment`: `kas:write`; `import_csv`: `members:import` ≤ 5 MB). Deteksi tipe dari isi (`http.DetectContentType`, bukan header klien); tolak SVG & executable; nama asli disanitasi; hitung SHA-256; simpan; audit. `downloadFile` memeriksa `org_id` + (untuk `signature`/`import_csv` hanya pemilik) dan mengirim `Content-Disposition`, `X-Content-Type-Options: nosniff`, `Cache-Control: private`. `deleteFile`: hanya pembuat atau pemegang permission terkait; soft delete saja (blob fisik dibiarkan; pembersihan blob di luar cakupan proyek ini). `getPublicFile` hanya `is_public`, `Cache-Control: public, max-age=3600`.

## C. Dokumentasi yang dihasilkan
`apps/api/internal/platform/README.md` (≤ 100 baris): cara modul memakai `auth.FromContext`, `audit.Record`, `seq.Next`, `pdf`, `storage`, `notify`, `testutil`, dengan contoh kode 1 modul fiktif. Ini rujukan wajib agent 06–12.

## Kriteria penerimaan
1. `make test-api` hijau, mencakup: matriks RBAC (tabel-driven: setiap role × setiap operasi di spec → status 200-family/403 sesuai matriks, untuk operasi yang sudah diimplementasikan; sisanya 501), rotasi & reuse-detection refresh token, CSRF (tanpa header → 403 `FORBIDDEN`), rate limit login (percobaan ke-6 → 429), cookie flag (httpOnly, SameSite, Secure mengikuti env), upload ditolak untuk mime palsu, modul OFF → 404 `MODULE_DISABLED` pada operasi `x-module` (gunakan operasi masjid yang masih stub), `seq` konkurensi, `pdf` render, `TestRoutesMatchSpec`.
2. Manual (curl dalam Docker): login → `getMe` → refresh → logout berurutan dengan cookie jar; hasilnya dicatat di "Laporan akhir" tugasmu.
3. `make check`, `make generate-check`, `make verify` (tanpa e2e) hijau.
4. Tidak ada query tanpa `org_id` (aturan #5 lulus); semua tulis memanggil `audit.Record`.
5. `platform/README.md` ada dan contohnya dikompilasi (`go vet` pada file contoh bertag `//go:build example`).

## Laporan akhir (diisi agent saat selesai)

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti:
  1. `make test-api` -> semua paket ok (app/server, auth, users, organization, files, platform/{auth,pdf,seq,sanitize,storage,httpx}, db). Mencakup matriks RBAC role x semua operasi spec (anon 401; ditolak 403; modul pending 501/422), rotasi + reuse-detection refresh, CSRF 403, rate limit (kegagalan ke-6 -> 429), flag cookie (httpOnly/SameSite=Lax/Secure ikut env), upload mime palsu/SVG/CSV-markup ditolak (415), modul OFF -> 404 MODULE_DISABLED (`GET /masjid/schedules`), seq 100 goroutine unik 1..100 tanpa celah + rollback tanpa bolong, PDF valid (`%PDF-`, 1 halaman, merge 2, teks "Rp"+latin terbukti lewat CMap ToUnicode), `TestRoutesMatchSpec`, `TestEveryOperationHasPermission`.
  2. Manual (curl dalam container api, cookie jar, setelah `make migrate && make seed`): csrf 200 -> login admin@alhikmah.test 200 -> me 200 -> refresh 200 -> me 200 -> pakai refresh token lama 401 (reuse) -> logout 204. Seed dijalankan 2x: "5 user baru" lalu "0 user baru" (idempoten).
  3. `make check` exit 0 (check-rules, tasks-check, go vet, golangci-lint, eslint, tsc); `make spec-check` ok (153 operasi); `make generate-check` hijau setelah commit tugas ini (file sqlc baru di db/gen harus ter-commit; diff nol dari generate); `make verify` = gabungan di atas + `make test` (e2e masih stub 14-qa).
  4. check-rules #5 lulus (semua query sqlc memuat org_id; 2 pengecualian beranotasi: `GetRefreshTokenForUpdate`, `GetPublicFile`). Semua tulis memanggil `audit.Record` dalam tx yang sama (login/logout/reuse/ganti sandi, users, org+settings+modul+logo, files).
  5. `platform/README.md` (<=100 baris) + `platform/example_module.go` bertag `example`: `go vet -tags example ./internal/platform/` lulus.
- Deviasi / keputusan konservatif yang diambil:
  - Platform audit/seq/notify memakai SQL pgx langsung (bukan sqlc) agar tidak bentrok kepemilikan file query modul lain; tetap memuat org_id.
  - Login dipilih per org lewat `DEFAULT_ORG_SLUG` (email unik hanya per org). Rate limiter menghitung hanya login GAGAL (5/menit per IP+email); kegagalan ke-6 -> 429 (juga untuk sandi benar).
  - CSRF: login & operasi `public` dikecualikan, KECUALI `refreshSession` (cookie-driven, tetap wajib CSRF). Refresh tidak di-audit (hanya login/logout/reuse/ganti sandi).
  - Kontrak menang atas teks tugas: `previewLetterNumbering` body `{letter_number_format, code, date, sequence}` -> `{number}`. `QRPNG` mengembalikan `([]byte, error)`.
  - `x-module` pada operasi publik tidak dicek middleware (org baru diketahui handler dari slug).
  - Operasi spec tanpa handler dijawab 501 NOT_IMPLEMENTED lewat chi NotFound/MethodNotAllowed (setelah Authorize), jadi modul belum-jadi tak perlu stub; `pendingTags` di `app/server/server_test.go` dikecilkan tiap tugas. `TestRBACMatrixMatchesWeb` skip sampai `permissions.ts` ada.
  - Router dirakit di paket baru `internal/app/server` (dipakai main & testutil; menghindari siklus impor). `testutil` memakai skema Postgres terisolasi per tes (bukan truncate) agar paket paralel aman.
  - Files: izin baca per purpose (mis. member_photo -> members:read; signature & import_csv hanya pembuat); `is_public` hanya berlaku untuk logo/poster/member_photo; delete 409 bila dipakai sebagai logo/TTD (referensi dari modul lain belum diperiksa: tugas 07-12 menambah). Purpose `document_signed/letter_pdf/receipt` tidak dapat diunggah klien (dibuat sistem lewat `files.Service.Save`).
  - Field nullable pada PATCH (tanpa bedakan absen vs null di tipe generate): nil = tidak berubah; kecuali `logo_file_id` dan string opsional organisasi yang membaca body mentah (null = kosongkan). `users.member_id` tidak bisa di-null-kan.
  - Validator OpenAPI: didaftarkan dekoder untuk Content-Type bagian berkas multipart (pdf/png/jpeg/webp/csv) dan `text/plain` bertipe (boolean/angka) agar multipart tidak 422; body > 26 MB -> 413.
  - Perbaikan review: (1) `middleware.RealIP` diganti `app/server/realip.go`: X-Real-IP/XFF hanya dipercaya bila RemoteAddr termasuk env `TRUSTED_PROXY` (IP/CIDR, default kosong = abaikan header); tes `TestRateLimitNotBypassedBySpoofedForwardedFor` (8 gagal dengan XFF beda -> 429) dan `TestForwardedForHonoredOnlyFromTrustedProxy`. (2) Cek super_admin terakhir kini `SELECT ... FOR UPDATE` (`LockActiveSuperAdmins`), dan `setModuleEnabled` membaca settings `FOR UPDATE` dalam tx yang sama. (3) `member_photo` tidak lagi boleh `is_public` (hanya logo & poster); tes `TestMemberPhotoNeverPublic`.
- Perubahan di luar Kepemilikan (file, alasan):
  - `apps/api/internal/config/config.go` (+field `TrustedProxy`) dan `.env.example` (+`TRUSTED_PROXY`): konfigurasi trusted proxy.
  - `apps/api/go.mod`: `go mod tidy` memindahkan `chromedp/cdproto` dan `x/image` dari indirect ke direct (dipakai langsung).
  - `apps/api/internal/db/gen/{auth,users,organization,files}.sql.go`: hasil sqlc untuk query milik tugas ini.
  - `apps/api/internal/modules/*/module.go` untuk auth/users/organization/files (milik tugas ini) kini memanggil `api.HandlerWithOptions`.
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada.
