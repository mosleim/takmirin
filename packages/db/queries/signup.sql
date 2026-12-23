-- name: SignupSlugUsedByOrg :one
-- rules:allow-no-org alamat unik di seluruh server, termasuk organisasi nonaktif (tanpa filter deleted_at)
SELECT EXISTS (SELECT 1 FROM organizations WHERE slug = $1);

-- name: GetPendingSignupBySlug :one
-- rules:allow-no-org organisasinya belum ada (org_id NULL)
SELECT * FROM signup_requests
WHERE slug = $1 AND org_id IS NULL AND deleted_at IS NULL AND expires_at > now();

-- name: LockSignup :exec
-- Menyerialkan pembuatan permintaan agar batas harian dan penggantian permintaan tidak balapan.
SELECT pg_advisory_xact_lock(hashtext('takmirin:signup'));

-- name: CountRecentSignups :one
-- rules:allow-no-org batas harian berlaku seluruh server, baris yang sudah dihapus tetap dihitung (emailnya sudah memakai kuota)
SELECT count(*) FROM signup_requests WHERE created_at > now() - interval '24 hours';

-- name: CountRecentSignupsByEmail :one
-- rules:allow-no-org batas per penerima berlaku seluruh server, baris yang sudah dihapus tetap dihitung
SELECT count(*) FROM signup_requests WHERE email = $1 AND created_at > now() - interval '24 hours';

-- name: ReleaseSignupSlug :exec
-- rules:allow-no-org organisasinya belum ada, melepas permintaan kedaluwarsa atau milik email yang sama
UPDATE signup_requests SET deleted_at = now()
WHERE slug = @slug AND org_id IS NULL AND deleted_at IS NULL AND (email = @email OR expires_at <= now());

-- name: CreateSignupRequest :one
-- rules:allow-no-org organisasinya belum ada
INSERT INTO signup_requests (org_name, org_kind, slug, full_name, email, password_hash, token_hash, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING id;

-- name: DeleteSignupRequest :exec
-- rules:allow-no-org permintaan yang emailnya gagal dikirim
UPDATE signup_requests SET deleted_at = now() WHERE id = $1 AND org_id IS NULL AND deleted_at IS NULL;

-- name: GetPendingSignupByToken :one
-- rules:allow-no-org organisasinya belum ada; tanpa kunci, hanya untuk memeriksa sandi di luar transaksi
SELECT * FROM signup_requests
WHERE token_hash = $1 AND org_id IS NULL AND deleted_at IS NULL AND expires_at > now();

-- name: LockPendingSignupByToken :one
-- rules:allow-no-org organisasinya belum ada; dikunci agar satu token hanya bisa ditukar sekali
SELECT * FROM signup_requests
WHERE token_hash = $1 AND org_id IS NULL AND deleted_at IS NULL AND expires_at > now()
FOR UPDATE;

-- name: MarkSignupVerified :exec
-- Hash sandi sudah disalin ke users, jadi tidak disimpan dua kali.
UPDATE signup_requests SET org_id = $2, password_hash = '' WHERE id = $1;

-- name: ExpireSignups :execrows
-- rules:allow-no-org pembersihan seluruh server, organisasinya belum ada
UPDATE signup_requests SET deleted_at = @now::timestamptz
WHERE org_id IS NULL AND deleted_at IS NULL AND expires_at <= @now::timestamptz;

-- name: PurgeSignupPasswords :execrows
-- rules:allow-no-org pembersihan seluruh server; barisnya tetap ada agar batas 24 jam tetap terhitung
UPDATE signup_requests SET password_hash = ''
WHERE password_hash <> '' AND created_at + interval '24 hours' <= @now::timestamptz
  AND (deleted_at IS NOT NULL OR org_id IS NOT NULL OR expires_at <= @now::timestamptz);
