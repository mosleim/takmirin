-- name: InsertFile :one
INSERT INTO files (org_id, storage_key, original_name, mime_type, size_bytes, sha256, purpose, is_public, created_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING *;

-- name: GetFile :one
SELECT * FROM files WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: GetPublicFile :one
-- rules:allow-no-org endpoint publik: berkas diakses lewat id dan hanya bila is_public
SELECT f.* FROM files f JOIN organizations o ON o.id = f.org_id AND o.deleted_at IS NULL AND o.access <> 'blocked'
WHERE f.id = $1 AND f.is_public AND f.deleted_at IS NULL;

-- name: SoftDeleteFile :execrows
UPDATE files SET deleted_at = now() WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: CountFileReferences :one
SELECT (SELECT count(*) FROM organization_settings os WHERE os.org_id = @org_id AND os.logo_file_id = @id)
     + (SELECT count(*) FROM users u WHERE u.org_id = @org_id AND u.signature_file_id = @id AND u.deleted_at IS NULL) AS refs;
