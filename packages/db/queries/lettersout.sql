-- name: GetLetterTemplate :one
SELECT * FROM letter_templates WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: LockLetterTemplate :one
SELECT * FROM letter_templates WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE;

-- name: ListLetterTemplates :many
SELECT * FROM letter_templates
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR name ILIKE '%' || sqlc.narg('q') || '%' OR code ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = '-name' THEN name END DESC,
  CASE WHEN @sort::text = 'created_at' THEN created_at END ASC,
  CASE WHEN @sort::text = '-created_at' THEN created_at END DESC,
  name ASC, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountLetterTemplates :one
SELECT count(*) FROM letter_templates
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR name ILIKE '%' || sqlc.narg('q') || '%' OR code ILIKE '%' || sqlc.narg('q') || '%');

-- name: InsertLetterTemplate :one
INSERT INTO letter_templates (org_id, name, code, subject_default, body_html, is_active, fields)
VALUES (@org_id, @name, @code, @subject_default, @body_html, @is_active, @fields)
RETURNING *;

-- name: UpdateLetterTemplate :one
UPDATE letter_templates SET
  name            = COALESCE(sqlc.narg('name'), name),
  code            = COALESCE(sqlc.narg('code'), code),
  subject_default = COALESCE(sqlc.narg('subject_default'), subject_default),
  body_html       = COALESCE(sqlc.narg('body_html'), body_html),
  is_active       = COALESCE(sqlc.narg('is_active'), is_active),
  fields          = COALESCE(sqlc.narg('fields')::jsonb, fields)
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteLetterTemplate :execrows
UPDATE letter_templates SET deleted_at = now() WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: GetLetterOut :one
SELECT * FROM letters_out WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: LockLetterOut :one
SELECT * FROM letters_out WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE;

-- name: ListLettersOut :many
SELECT * FROM letters_out
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('code')::text IS NULL OR code = sqlc.narg('code'))
  AND (sqlc.narg('date_from')::date IS NULL OR letter_date >= sqlc.narg('date_from'))
  AND (sqlc.narg('date_to')::date IS NULL OR letter_date <= sqlc.narg('date_to'))
  AND (sqlc.narg('q')::text IS NULL OR subject ILIKE '%' || sqlc.narg('q') || '%' OR recipient ILIKE '%' || sqlc.narg('q') || '%'
       OR number_text ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'letter_date' THEN letter_date END ASC,
  letter_date DESC, created_at DESC, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountLettersOut :one
SELECT count(*) FROM letters_out
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('code')::text IS NULL OR code = sqlc.narg('code'))
  AND (sqlc.narg('date_from')::date IS NULL OR letter_date >= sqlc.narg('date_from'))
  AND (sqlc.narg('date_to')::date IS NULL OR letter_date <= sqlc.narg('date_to'))
  AND (sqlc.narg('q')::text IS NULL OR subject ILIKE '%' || sqlc.narg('q') || '%' OR recipient ILIKE '%' || sqlc.narg('q') || '%'
       OR number_text ILIKE '%' || sqlc.narg('q') || '%');

-- name: InsertLetterOut :one
INSERT INTO letters_out (org_id, template_id, code, recipient, subject, body_html, letter_date, signer_ids, created_by, fields, field_values)
VALUES (@org_id, @template_id, @code, @recipient, @subject, @body_html, @letter_date, @signer_ids, @created_by, @fields, @field_values)
RETURNING *;

-- name: UpdateLetterOutDraft :one
UPDATE letters_out SET
  template_id = CASE WHEN @set_template::boolean THEN sqlc.narg('template_id')::uuid ELSE template_id END,
  code        = COALESCE(sqlc.narg('code'), code),
  recipient   = COALESCE(sqlc.narg('recipient'), recipient),
  subject     = COALESCE(sqlc.narg('subject'), subject),
  body_html   = COALESCE(sqlc.narg('body_html'), body_html),
  letter_date = COALESCE(sqlc.narg('letter_date'), letter_date),
  signer_ids  = COALESCE(sqlc.narg('signer_ids')::uuid[], signer_ids),
  fields      = COALESCE(sqlc.narg('fields')::jsonb, fields),
  field_values = COALESCE(sqlc.narg('field_values')::jsonb, field_values)
WHERE org_id = @org_id AND id = @id AND status = 'draft' AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteLetterOutDraft :execrows
UPDATE letters_out SET deleted_at = now() WHERE org_id = $1 AND id = $2 AND status = 'draft' AND deleted_at IS NULL;

-- name: SubmitLetterOut :one
UPDATE letters_out SET status = 'review', submitted_at = now(), review_note = NULL
WHERE org_id = $1 AND id = $2 AND status = 'draft' AND deleted_at IS NULL
RETURNING *;

-- name: RejectLetterOut :one
UPDATE letters_out SET status = 'draft', review_note = @note
WHERE org_id = @org_id AND id = @id AND status = 'review' AND deleted_at IS NULL
RETURNING *;

-- name: ApproveLetterOut :one
UPDATE letters_out SET status = 'signing', number_seq = @number_seq, number_text = @number_text,
  number_scope_key = @scope_key, number_period_key = @period_key, document_id = @document_id, approved_at = now()
WHERE org_id = @org_id AND id = @id AND status = 'review' AND deleted_at IS NULL
RETURNING *;

-- name: VoidLetterOut :one
UPDATE letters_out SET status = 'void', void_reason = @reason, voided_at = now()
WHERE org_id = @org_id AND id = @id AND status = 'signing' AND deleted_at IS NULL
RETURNING *;

-- name: LockLetterOutByDocument :one
SELECT * FROM letters_out WHERE org_id = $1 AND document_id = $2 AND deleted_at IS NULL FOR UPDATE;

-- name: PublishLetterOut :one
UPDATE letters_out SET status = 'published', published_at = now()
WHERE org_id = $1 AND id = $2 AND status = 'signing'
RETURNING *;

-- name: VoidLetterOutByDecline :one
UPDATE letters_out SET status = 'void', void_reason = @reason, voided_at = now()
WHERE org_id = @org_id AND id = @id AND status = 'signing'
RETURNING *;

-- name: ListActivePeriodOfficers :many
-- Pemegang jabatan periode aktif untuk {{nama:Jabatan}}; baris pertama per jabatan yang dipakai.
SELECT p.title, COALESCE(m.full_name, pa.holder_name, '')::text AS name
FROM position_assignments pa
JOIN positions p ON p.id = pa.position_id AND p.org_id = pa.org_id AND p.deleted_at IS NULL
JOIN periods pe ON pe.id = p.period_id AND pe.org_id = p.org_id AND pe.is_active AND pe.deleted_at IS NULL
LEFT JOIN members m ON m.id = pa.member_id AND m.org_id = pa.org_id AND m.deleted_at IS NULL
WHERE pa.org_id = @org_id AND pa.deleted_at IS NULL AND (pa.member_id IS NULL OR m.id IS NOT NULL)
  AND pa.start_date <= @today::date AND (pa.end_date IS NULL OR pa.end_date >= @today::date)
ORDER BY p.sort_order, p.title, p.id, pa.sort_order, pa.start_date, pa.id;
