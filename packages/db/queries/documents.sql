-- name: InsertDocument :one
INSERT INTO documents (org_id, title, category, kind, source_letter_out_id, file_id, file_sha256, status, locked_at, created_by)
VALUES (@org_id, @title, @category, @kind, @source_letter_out_id, @file_id, @file_sha256, @status, sqlc.narg('locked_at'), @created_by)
RETURNING *;

-- name: GetDocument :one
SELECT * FROM documents WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: GetDocumentForUpdate :one
SELECT * FROM documents WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE;

-- name: GetDocumentByVerifyCode :one
-- rules:allow-no-org endpoint publik verifikasi: verify_code unik global; org diturunkan dari baris dokumen
SELECT d.*, o.name AS org_name
FROM documents d JOIN organizations o ON o.id = d.org_id AND o.deleted_at IS NULL AND o.access <> 'blocked'
WHERE d.verify_code = $1 AND d.deleted_at IS NULL;

-- name: ListDocuments :many
SELECT d.* FROM documents d
WHERE d.org_id = @org_id AND d.deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR d.status = sqlc.narg('status'))
  AND (sqlc.narg('category')::text IS NULL OR d.category = sqlc.narg('category'))
  AND (sqlc.narg('q')::text IS NULL OR d.title ILIKE '%' || sqlc.narg('q') || '%')
  AND (@scope::text <> 'signed' OR d.status = 'signed')
  AND (@scope::text <> 'awaiting_my_signature' OR (d.status = 'signing' AND EXISTS (
        SELECT 1 FROM document_signatures s
        WHERE s.org_id = d.org_id AND s.document_id = d.id AND s.signer_user_id = @user_id AND s.status = 'pending'
          AND NOT EXISTS (SELECT 1 FROM document_signatures p
                          WHERE p.org_id = d.org_id AND p.document_id = d.id AND p.status = 'pending' AND p.step_order < s.step_order))))
ORDER BY
  CASE WHEN @sort::text = 'created_at' THEN d.created_at END ASC,
  CASE WHEN @sort::text = 'title' THEN d.title END ASC,
  CASE WHEN @sort::text = '-title' THEN d.title END DESC,
  CASE WHEN @sort::text = 'completed_at' THEN d.completed_at END ASC NULLS LAST,
  CASE WHEN @sort::text = '-completed_at' THEN d.completed_at END DESC NULLS LAST,
  d.created_at DESC, d.id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountDocuments :one
SELECT count(*) FROM documents d
WHERE d.org_id = @org_id AND d.deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR d.status = sqlc.narg('status'))
  AND (sqlc.narg('category')::text IS NULL OR d.category = sqlc.narg('category'))
  AND (sqlc.narg('q')::text IS NULL OR d.title ILIKE '%' || sqlc.narg('q') || '%')
  AND (@scope::text <> 'signed' OR d.status = 'signed')
  AND (@scope::text <> 'awaiting_my_signature' OR (d.status = 'signing' AND EXISTS (
        SELECT 1 FROM document_signatures s
        WHERE s.org_id = d.org_id AND s.document_id = d.id AND s.signer_user_id = @user_id AND s.status = 'pending'
          AND NOT EXISTS (SELECT 1 FROM document_signatures p
                          WHERE p.org_id = d.org_id AND p.document_id = d.id AND p.status = 'pending' AND p.step_order < s.step_order))));

-- name: SoftDeleteDocument :execrows
UPDATE documents SET deleted_at = now() WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: LockDocumentForSigning :one
UPDATE documents SET status = 'signing', locked_at = now()
WHERE org_id = $1 AND id = $2 AND status = 'draft' AND locked_at IS NULL AND deleted_at IS NULL
RETURNING *;

-- name: CompleteDocument :one
UPDATE documents SET status = 'signed', completed_at = now(), signed_file_id = @signed_file_id, signed_sha256 = @signed_sha256
WHERE org_id = @org_id AND id = @id AND status = 'signing' AND deleted_at IS NULL
RETURNING *;

-- name: DeclineDocument :one
UPDATE documents SET status = 'declined', declined_reason = @reason
WHERE org_id = @org_id AND id = @id AND status IN ('draft', 'signing') AND deleted_at IS NULL
RETURNING *;

-- name: DeleteDocumentSignatures :exec
DELETE FROM document_signatures WHERE org_id = $1 AND document_id = $2;

-- name: InsertDocumentSignature :one
INSERT INTO document_signatures (org_id, document_id, signer_user_id, step_order)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: ListSignaturesByDocuments :many
SELECT s.*, u.full_name AS signer_name, u.role AS signer_role
FROM document_signatures s JOIN users u ON u.id = s.signer_user_id AND u.org_id = s.org_id
WHERE s.org_id = @org_id AND s.document_id = ANY(@document_ids::uuid[])
ORDER BY s.document_id, s.step_order;

-- name: ListSignaturesPage :many
SELECT s.*, u.full_name AS signer_name, u.role AS signer_role
FROM document_signatures s JOIN users u ON u.id = s.signer_user_id AND u.org_id = s.org_id
WHERE s.org_id = @org_id AND s.document_id = @document_id
  AND (sqlc.narg('q')::text IS NULL OR u.full_name ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = '-step_order' THEN s.step_order END DESC,
  s.step_order
LIMIT @row_limit OFFSET @row_offset;

-- name: CountSignatures :one
SELECT count(*) FROM document_signatures s JOIN users u ON u.id = s.signer_user_id AND u.org_id = s.org_id
WHERE s.org_id = @org_id AND s.document_id = @document_id
  AND (sqlc.narg('q')::text IS NULL OR u.full_name ILIKE '%' || sqlc.narg('q') || '%');

-- name: MarkSignatureSigned :one
UPDATE document_signatures SET status = 'signed', signed_at = now(), doc_sha256 = @doc_sha256,
  signature_file_id = @signature_file_id, ip = @ip, user_agent = @user_agent
WHERE org_id = @org_id AND id = @id AND status = 'pending'
RETURNING *;

-- name: MarkSignatureDeclined :one
UPDATE document_signatures SET status = 'declined', signed_at = now(), decline_reason = @reason, ip = @ip, user_agent = @user_agent
WHERE org_id = @org_id AND id = @id AND status = 'pending'
RETURNING *;

-- name: ListSignerCandidates :many
SELECT id, full_name, role, (signature_file_id IS NOT NULL)::boolean AS has_signature
FROM users
WHERE org_id = @org_id AND deleted_at IS NULL AND is_active AND role = ANY(@roles::text[])
  AND (sqlc.narg('q')::text IS NULL OR full_name ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = '-full_name' THEN full_name END DESC,
  full_name, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountSignerCandidates :one
SELECT count(*) FROM users
WHERE org_id = @org_id AND deleted_at IS NULL AND is_active AND role = ANY(@roles::text[])
  AND (sqlc.narg('q')::text IS NULL OR full_name ILIKE '%' || sqlc.narg('q') || '%');

-- name: ListActiveSignerUsers :many
SELECT id FROM users
WHERE org_id = @org_id AND deleted_at IS NULL AND is_active AND role = ANY(@roles::text[]) AND id = ANY(@ids::uuid[]);

-- name: SetUserSignatureFile :exec
UPDATE users SET signature_file_id = @file_id WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: GetOrgForSheet :one
SELECT o.id, o.slug, o.name, o.address, s.timezone
FROM organizations o JOIN organization_settings s ON s.org_id = o.id
WHERE o.id = $1 AND o.deleted_at IS NULL;
