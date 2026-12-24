-- name: GetUser :one
SELECT * FROM users WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: ListUsers :many
SELECT * FROM users
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('role')::text IS NULL OR role = sqlc.narg('role'))
  AND (sqlc.narg('is_active')::boolean IS NULL OR is_active = sqlc.narg('is_active'))
  AND (sqlc.narg('q')::text IS NULL OR full_name ILIKE '%' || sqlc.narg('q') || '%' OR email::text ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'full_name' THEN full_name END ASC,
  CASE WHEN @sort::text = '-full_name' THEN full_name END DESC,
  CASE WHEN @sort::text = 'email' THEN email::text END ASC,
  CASE WHEN @sort::text = '-email' THEN email::text END DESC,
  CASE WHEN @sort::text = 'role' THEN role END ASC,
  CASE WHEN @sort::text = '-role' THEN role END DESC,
  CASE WHEN @sort::text = 'created_at' THEN created_at END ASC,
  CASE WHEN @sort::text = 'last_login_at' THEN last_login_at END ASC NULLS LAST,
  CASE WHEN @sort::text = '-last_login_at' THEN last_login_at END DESC NULLS LAST,
  created_at DESC, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountUsers :one
SELECT count(*) FROM users
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('role')::text IS NULL OR role = sqlc.narg('role'))
  AND (sqlc.narg('is_active')::boolean IS NULL OR is_active = sqlc.narg('is_active'))
  AND (sqlc.narg('q')::text IS NULL OR full_name ILIKE '%' || sqlc.narg('q') || '%' OR email::text ILIKE '%' || sqlc.narg('q') || '%');

-- name: CreateUser :one
INSERT INTO users (org_id, email, password_hash, full_name, role, member_id)
VALUES (@org_id, @email, @password_hash, @full_name, @role, @member_id)
RETURNING *;

-- name: UpdateUser :one
UPDATE users SET
  full_name = COALESCE(sqlc.narg('full_name'), full_name),
  role      = COALESCE(sqlc.narg('role'), role),
  is_active = COALESCE(sqlc.narg('is_active'), is_active),
  member_id = COALESCE(sqlc.narg('member_id'), member_id)
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: UpdateUserFullName :one
UPDATE users SET full_name = @full_name
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteUser :execrows
UPDATE users SET deleted_at = now(), is_active = false
WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: SetUserPassword :exec
UPDATE users SET password_hash = @password_hash WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: CountActiveSuperAdmins :one
SELECT count(*) FROM users
WHERE org_id = $1 AND role = 'super_admin' AND is_active AND deleted_at IS NULL;

-- name: MemberExists :one
SELECT EXISTS (SELECT 1 FROM members WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL);

-- name: LockActiveSuperAdmins :many
SELECT id FROM users
WHERE org_id = $1 AND role = 'super_admin' AND is_active AND deleted_at IS NULL
FOR UPDATE;

-- name: ListPlatformUsers :many
-- Kolom disebut satu per satu agar password_hash tidak pernah ikut terbaca.
SELECT id, full_name, email, role, is_active, last_login_at, created_at FROM users
WHERE org_id = @org_id AND deleted_at IS NULL
ORDER BY created_at, id;
