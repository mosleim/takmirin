-- name: GetLoginUser :one
-- Login memilih org lewat slug (DEFAULT_ORG_SLUG) lalu mencari user aktif/tidak terhapus di org itu.
SELECT u.* FROM users u
JOIN organizations o ON o.id = u.org_id
WHERE o.slug = @org_slug AND o.deleted_at IS NULL AND u.email = @email AND u.deleted_at IS NULL;

-- name: TouchLastLogin :exec
UPDATE users SET last_login_at = now() WHERE org_id = $1 AND id = $2;

-- name: CreateRefreshToken :one
INSERT INTO refresh_tokens (org_id, user_id, family_id, token_hash, expires_at, user_agent, ip)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id;

-- name: GetRefreshTokenForUpdate :one
-- rules:allow-no-org pencarian lewat hash token rahasia sebelum org diketahui (org diambil dari barisnya)
SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE;

-- name: RotateRefreshToken :execrows
UPDATE refresh_tokens SET revoked_at = now(), replaced_by = @new_id
WHERE org_id = @org_id AND id = @id AND revoked_at IS NULL;

-- name: RevokeRefreshFamily :exec
UPDATE refresh_tokens SET revoked_at = now()
WHERE org_id = $1 AND family_id = $2 AND revoked_at IS NULL;

-- name: RevokeUserRefreshTokens :exec
UPDATE refresh_tokens SET revoked_at = now()
WHERE org_id = $1 AND user_id = $2 AND revoked_at IS NULL;

-- name: RevokeUserRefreshTokensExceptFamily :exec
UPDATE refresh_tokens SET revoked_at = now()
WHERE org_id = @org_id AND user_id = @user_id AND family_id <> @except_family AND revoked_at IS NULL;
