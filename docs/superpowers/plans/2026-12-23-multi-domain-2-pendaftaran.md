# Pendaftaran Mandiri dan Lupa Sandi (bagian 2/3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** API pendaftaran organisasi dengan verifikasi email Resend, dan lupa sandi lewat email.

**Architecture:** `platform/mail` membungkus Resend di balik satu antarmuka. Modul baru `signup` menyimpan permintaan, lalu membuat organisasi saat diverifikasi memakai fungsi yang sama dengan `bootstrap`. Lupa sandi masuk modul `auth`.

**Tech Stack:** Go 1.23, sqlc, golang-migrate, Resend HTTP API, Cloudflare Turnstile, React.

**Spec:** `docs/superpowers/specs/2026-12-23-multi-domain-design.md` (Tahap 2 dan Lupa sandi).

**Butuh:** bagian 1 selesai (`tenant.Slug`, `tenant.PublicURL`, `tenant.Org`, `WithBaseDomain`).

## Global Constraints

- Semua batasan di rencana bagian 1 berlaku.
- Env baru: `SIGNUP_ORIGIN`, `RESERVED_SLUGS` (pisah koma), `RESEND_API_KEY`, `MAIL_FROM`, `TURNSTILE_SECRET_KEY`, `SIGNUP_DAILY_LIMIT` (bawaan 50).
- `SIGNUP_ORIGIN` diisi tanpa `BASE_DOMAIN`, `RESEND_API_KEY`, atau `MAIL_FROM` → server menolak start.
- Fitur mati → endpoint 404; instalasi satu domain tidak wajib punya Resend/Turnstile.
- Alamat: 3–40 karakter `a-z 0-9 -`, tidak diawali/diakhiri `-`, tidak berawalan `xn--`. Terlarang bawaan: `www api app admin mail signup files default-site` plus `RESERVED_SLUGS`.
- Sandi minimal 12 karakter. Token pendaftaran berlaku 24 jam; token lupa sandi 1 jam; keduanya sekali pakai dan disimpan sebagai `auth.HashToken`.
- Tautan di email dibangun dari setelan, tidak pernah dari header `Host`.
- Tabel baru punya `org_id` dan `deleted_at`; `scripts/check-rules.sh` tidak diubah. Query tanpa filter org diberi `-- rules:allow-no-org <alasan>`.
- Operasi kontrak naik dari 154 ke 160: perbarui `EXPECTED_OPS` dan tambahkan `signup` ke `TAGS` di `scripts/check-spec.sh`.
- Sandi, token, dan kunci API tidak pernah masuk log, kecuali tautan pada `LogSender` di `APP_ENV=dev`.

## Review Focus

- Email belum sampai lalu orang mendaftar lagi dengan email dan alamat yang sama: permintaan lama diganti dan email dikirim ulang, bukan "alamat sudah dipakai" (Task 3).
- Alamat atau email diketik dengan huruf besar atau spasi di ujung: dinormalkan (Task 3).
- Tautan verifikasi diklik dua kali: kali kedua pesan jelas, tanpa organisasi ganda (Task 4).
- Alamat keburu dipakai (dibuat manual) antara daftar dan verifikasi: 409, tidak ada organisasi setengah jadi (Task 4).
- Dua permintaan lupa sandi: hanya tautan terakhir berlaku; pengguna nonaktif tidak dikirimi (Task 5).

---

### Task 1: Pengirim email dan setelan

**Files:**
- Create: `apps/api/internal/platform/mail/{mail,resend,queue}.go`, `resend_test.go`
- Modify: `apps/api/internal/config/config.go`, `apps/api/internal/app/deps.go`, `apps/api/internal/platform/testutil/env.go`, `apps/api/cmd/server/main.go`
- Test: `apps/api/internal/config/config_test.go`

**Interfaces:**
- Produces:
  - `type mail.Message struct{ To, Subject, Text, HTML string }`
  - `type mail.Sender interface{ Send(ctx context.Context, m Message) error }`
  - `mail.NewResend(apiKey, from, baseURL string) Sender` (baseURL bawaan `https://api.resend.com`; `POST /emails`, `Authorization: Bearer`, body `from,to[],subject,html,text`; non-2xx = error; timeout 10 detik)
  - `mail.LogSender{Log zerolog.Logger}` dipakai bila `APP_ENV=dev` dan `RESEND_API_KEY=log`
  - `type mail.Queue` dengan `Sender`, `Go(m Message)` (asinkron, error di-log), `Wait()`
  - `app.Deps.Mail *mail.Queue` (nil bila mati); `Config.MailEnabled() bool`, `Config.SignupEnabled() bool`, serta field env di Global Constraints
  - `testutil.MailRecorder{Sent []mail.Message; Fail error}`, `testutil.WithSignup(origin string) Option`, `testutil.WithMail() Option`, `Env.Mail *MailRecorder`

- [ ] **Step 1: Tes gagal:** `TestResendSend` (server `httptest`: path, header, body sesuai; status 422 → error); `TestSignupConfig` (tiga kombinasi kurang pada `Load()` → error; lengkap → ok; semua kosong → ok).
- [ ] **Step 2:** Gagal.
- [ ] **Step 3:** Implementasikan; `main` memanggil `defer d.Mail.Wait()` bila tidak nil.
- [ ] **Step 4:** Lulus.
- [ ] **Step 5:** Commit `feat(api): pengirim email Resend`.

### Task 2: Fungsi pembuatan organisasi bersama

**Files:**
- Create: `apps/api/internal/platform/orgcreate/orgcreate.go`
- Modify: `apps/api/internal/platform/bootstrap/bootstrap.go`
- Test: `apps/api/internal/platform/orgcreate/orgcreate_test.go`

**Interfaces:**
- Produces: `orgcreate.Create(ctx context.Context, tx pgx.Tx, q *db.Queries, p Params) (db.Organization, db.User, error)` dengan `Params{Name, Slug, Kind, Email, FullName, PasswordHash, AuditSummary string}`. Membuat org, pengaturan (modul `masjid` bila kind masjid), `super_admin`, dan audit keduanya. Tidak meng-commit.

- [ ] **Step 1: Tes gagal:** membuat org masjid → modul `["masjid"]`, user `super_admin`, 2 baris audit; slug ganda → error `23505`.
- [ ] **Step 2:** Gagal.
- [ ] **Step 3:** Pindahkan logika dari `bootstrap.Run`, yang tetap memakai org yang sudah ada bila slug cocok.
- [ ] **Step 4:** `make test-api` lulus, termasuk tes bootstrap lama.
- [ ] **Step 5:** Commit `refactor(api): pembuatan organisasi dipakai bersama`.

### Task 3: Daftar dan cek alamat

**Files:**
- Create: `packages/db/migrations/000012_signup.{up,down}.sql`, `packages/db/queries/signup.sql`, `apps/api/internal/modules/signup/{module,handler,service,slug,turnstile}.go`, `service_test.go`, `apps/api/internal/app/server/cors.go`
- Modify: `packages/openapi/openapi.yaml`, `apps/api/internal/modules/registry.go`, `apps/api/internal/app/server/router.go`, `scripts/check-spec.sh`, hasil `make generate`

**Interfaces:**
- Consumes: `app.Deps.Mail`, `Config.SignupEnabled()`.
- Produces:
  - Tabel `signup_requests`: `id, org_id uuid NULL REFERENCES organizations, org_name, org_kind, slug, full_name, email citext, password_hash, token_hash UNIQUE, expires_at, created_at, updated_at, deleted_at`; unique parsial `(slug) WHERE deleted_at IS NULL AND org_id IS NULL`. `org_id` terisi setelah diverifikasi.
  - Kontrak (tag `signup`, `x-permission: public`): `GET /public/signup/slug?slug=` `checkSignupSlug` → `{available: bool, reason?: string}`; `POST /public/signup` `createSignup` `{org_name, org_kind, slug, full_name, email, password, turnstile_token?}` → `OkResult` (409 alamat terpakai, 422, 429); `POST /public/signup/verify` `verifySignup` `{token, password}` → `{slug, login_url}`.
  - `func ValidateSlug(slug string, reserved []string) error` di `slug.go`
  - `func corsFor(origin string) func(http.Handler) http.Handler`: hanya path `/api/v1/public/signup*`, `Allow-Methods GET, POST`, `Allow-Headers Content-Type`, preflight 204, tanpa credentials; dipasang sebelum CSRF.

- [ ] **Step 1: Tes gagal** (`WithBaseDomain`, `WithSignup("https://depan.test")`):
  - `ValidateSlug`: tolak `ab`, `-abc`, `abc-`, `xn--abc`, `www`, `signup`, entri `RESERVED_SLUGS`; terima `masjid-1`.
  - Daftar sukses: 200, tidak ada organisasi baru, satu email ke pendaftar berisi `https://depan.test/verifikasi?token=`; hash sandi tersimpan, bukan sandinya.
  - `"  Masjid-Baru "` dan email berhuruf besar tersimpan `masjid-baru` dan huruf kecil.
  - Alamat dipakai organisasi, ditahan email lain, atau terlarang → 409/422 dan `checkSignupSlug` `available=false`.
  - Daftar ulang email+slug sama → 200, hanya satu permintaan aktif, email kedua terkirim, token pertama tidak berlaku.
  - Permintaan kedaluwarsa tidak menahan alamat.
  - `Mail.Fail` → 500 dan alamat bebas lagi.
  - Permintaan ke-6 dari satu IP dalam 1 jam → 429; melewati `SIGNUP_DAILY_LIMIT` → 429.
  - Fitur mati → 404.
  - CORS: preflight dari `https://depan.test` 204 dengan header; origin lain tanpa `Access-Control-Allow-Origin`.
  - `TURNSTILE_SECRET_KEY` diisi, token kosong atau ditolak server tiruan → 422.
- [ ] **Step 2:** Gagal.
- [ ] **Step 3:** Ubah kontrak, migrasi, query, `make generate`, lalu implementasi. Email dikirim sinkron (`Sender.Send`) setelah commit; bila gagal, permintaan di-soft-delete. Turnstile: `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` (URL bisa diganti di tes) dengan `secret, response, remoteip`.
- [ ] **Step 4:** `make test-api`, `make spec-check` (157 operasi; set `EXPECTED_OPS=157` sementara), `make check` lulus.
- [ ] **Step 5:** Commit `feat(api): pendaftaran organisasi`.

### Task 4: Verifikasi pendaftaran

**Files:**
- Modify: `apps/api/internal/modules/signup/{handler,service}.go`, `packages/db/queries/signup.sql`, `apps/api/cmd/server/main.go`
- Test: `apps/api/internal/modules/signup/verify_test.go`

**Interfaces:**
- Consumes: `orgcreate.Create`, `tenant.PublicURL`.
- Produces: `signup.CleanupJob(d *app.Deps) worker.Job` (soft-delete permintaan kedaluwarsa), didaftarkan bila signup aktif.

- [ ] **Step 1: Tes gagal**
  - Alur penuh: daftar → ambil token dari email → verify → `login_url == "http(s)://masjid-baru.induk.test[:port]/login"` sesuai `PublicBaseURL`; login dengan `Host` organisasi baru → 200, role `super_admin`.
  - Verify kedua → 409 `INVALID_STATE` "Tautan tidak berlaku", jumlah organisasi tetap.
  - Token acak atau kedaluwarsa → 409 yang sama.
  - Slug dibuat lewat `CreateOrg` sebelum verify → 409 `CONFLICT`; tidak ada user baru.
- [ ] **Step 2:** Gagal.
- [ ] **Step 3:** Satu transaksi: kunci baris (`FOR UPDATE`), `orgcreate.Create`, isi `org_id`.
- [ ] **Step 4:** `make test-api` lulus.
- [ ] **Step 5:** Commit `feat(api): verifikasi pendaftaran`.

### Task 5: Lupa sandi (API)

**Files:**
- Create: `packages/db/migrations/000013_password_reset.{up,down}.sql`, `apps/api/internal/modules/auth/reset.go`, `reset_test.go`
- Modify: `packages/db/queries/auth.sql`, `packages/openapi/openapi.yaml`, `apps/api/internal/modules/auth/handler.go`, `scripts/check-spec.sh` (`EXPECTED_OPS=160`), hasil `make generate`

**Interfaces:**
- Consumes: `tenant.Slug`, `tenant.PublicURL`, `Deps.Mail.Go`.
- Produces (tag `auth`, `x-permission: public`): `GET /auth/config` `getAuthConfig` → `{password_reset: bool}`; `POST /auth/forgot-password` `forgotPassword` `{email}` → `OkResult`; `POST /auth/reset-password` `resetPassword` `{token, password}` → 204. Tabel `password_reset_tokens(id, org_id, user_id, token_hash UNIQUE, expires_at, created_at, updated_at, deleted_at)`.

- [ ] **Step 1: Tes gagal**
  - Email terdaftar dan tak terdaftar: respons identik; setelah `Mail.Wait()` hanya yang terdaftar dikirimi, tautan `<PublicURL org>/atur-sandi?token=`.
  - Mode satu domain dengan `WithMail()`: tautan memakai `PublicBaseURL` walau `Host` dipalsukan.
  - Reset: sandi lama ditolak, baru diterima, refresh token lama 401, baris audit ada.
  - Token dipakai ulang, kedaluwarsa, digantikan permintaan baru, atau dipakai di host organisasi lain → 409 "Tautan tidak berlaku".
  - Pengguna nonaktif tidak dikirimi.
  - Lebih dari 3 permintaan per email per jam atau 10 per IP per jam → tetap `OkResult` untuk email, 429 untuk IP.
  - Email mati → `password_reset=false`, dua endpoint lain 404.
- [ ] **Step 2:** Gagal.
- [ ] **Step 3:** Kontrak, migrasi, query, `make generate`, implementasi; reset dalam satu transaksi dengan `revokeAll`.
- [ ] **Step 4:** `make test-api`, `make spec-check`, `make check` lulus.
- [ ] **Step 5:** Commit `feat(api): lupa sandi lewat email`.

### Task 6: Lupa sandi (web) dan dokumentasi

**Files:**
- Create: `apps/web/src/hooks/usePasswordReset.ts`, `apps/web/src/routes/auth/{ForgotPasswordPage,ResetPasswordPage}.tsx`, `apps/web/src/routes/auth/password-reset.test.tsx`
- Modify: `apps/web/src/routes/auth/{routes.tsx,LoginPage.tsx}`, `apps/web/src/routes/index.tsx` (`OPEN_PATHS`), `.env.example`, `docs/samples/env.prod.example`, `docs/OPERATIONS.md`

**Interfaces:**
- Consumes: hook Orval `useGetAuthConfig`, `useForgotPassword`, `useResetPassword`.
- Produces: rute `/lupa-sandi`, `/atur-sandi?token=`; `useAuthConfig()`, `useForgot()`, `useReset()`.

- [ ] **Step 1: Tes gagal**
  - Tautan "Lupa sandi?" tampil hanya bila `password_reset=true`.
  - Kirim email → "Bila email itu terdaftar, tautan sudah kami kirim."
  - `/atur-sandi` tanpa token atau respons 409 → "Tautan tidak berlaku" + tautan ke `/lupa-sandi`.
  - Sandi < 12 karakter atau konfirmasi beda ditolak di form; sukses → `/login` dengan toast "Sandi diperbarui".
- [ ] **Step 2:** `make test-web`; gagal.
- [ ] **Step 3:** Implementasikan memakai `Card`, `FormField`, `Input`, `StickyActionBar` seperti `LoginPage`.
- [ ] **Step 4:** `make test-web`, `make check` lulus; `make shot ID=lupa-sandi PATHS=/lupa-sandi,/atur-sandi`. Dokumentasikan env baru, verifikasi domain pengirim di Resend, dan isi `RESERVED_SLUGS` server bersama (nama halaman depan, nama host API, dan subdomain lain yang sudah dipakai).
- [ ] **Step 5:** Commit `feat(web): halaman lupa sandi`.
