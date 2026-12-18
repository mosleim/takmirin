-- name: GetLetterIn :one
SELECT * FROM letters_in WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: LockLetterIn :one
SELECT * FROM letters_in WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE;

-- name: ListLettersIn :many
SELECT * FROM letters_in
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('category')::text IS NULL OR category = sqlc.narg('category'))
  AND (sqlc.narg('date_from')::date IS NULL OR received_date >= sqlc.narg('date_from'))
  AND (sqlc.narg('date_to')::date IS NULL OR received_date <= sqlc.narg('date_to'))
  AND (sqlc.narg('q')::text IS NULL OR subject ILIKE '%' || sqlc.narg('q') || '%' OR sender ILIKE '%' || sqlc.narg('q') || '%'
       OR letter_number ILIKE '%' || sqlc.narg('q') || '%' OR agenda_no ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'received_date' THEN received_date END ASC,
  CASE WHEN @sort::text = 'agenda_no' THEN agenda_no END ASC,
  received_date DESC, created_at DESC, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountLettersIn :one
SELECT count(*) FROM letters_in
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('category')::text IS NULL OR category = sqlc.narg('category'))
  AND (sqlc.narg('date_from')::date IS NULL OR received_date >= sqlc.narg('date_from'))
  AND (sqlc.narg('date_to')::date IS NULL OR received_date <= sqlc.narg('date_to'))
  AND (sqlc.narg('q')::text IS NULL OR subject ILIKE '%' || sqlc.narg('q') || '%' OR sender ILIKE '%' || sqlc.narg('q') || '%'
       OR letter_number ILIKE '%' || sqlc.narg('q') || '%' OR agenda_no ILIKE '%' || sqlc.narg('q') || '%');

-- name: InsertLetterIn :one
INSERT INTO letters_in (org_id, agenda_no, letter_number, sender, subject, letter_date, received_date, category, summary, created_by)
VALUES (@org_id, @agenda_no, @letter_number, @sender, @subject, @letter_date, @received_date, @category, @summary, @created_by)
RETURNING *;

-- name: UpdateLetterIn :one
UPDATE letters_in SET
  letter_number = COALESCE(sqlc.narg('letter_number'), letter_number),
  sender        = COALESCE(sqlc.narg('sender'), sender),
  subject       = COALESCE(sqlc.narg('subject'), subject),
  letter_date   = COALESCE(sqlc.narg('letter_date'), letter_date),
  received_date = COALESCE(sqlc.narg('received_date'), received_date),
  category      = COALESCE(sqlc.narg('category'), category),
  summary       = COALESCE(sqlc.narg('summary'), summary)
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SetLetterInStatus :one
UPDATE letters_in SET status = @status WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL RETURNING *;

-- name: SoftDeleteLetterIn :execrows
UPDATE letters_in SET deleted_at = now() WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: ListLetterInAttachments :many
SELECT a.letter_in_id, f.* FROM letter_in_attachments a
JOIN files f ON f.id = a.file_id AND f.org_id = a.org_id
WHERE a.org_id = @org_id AND a.letter_in_id = ANY(@letter_ids::uuid[]) AND f.deleted_at IS NULL
ORDER BY a.created_at, f.id;

-- name: CountLetterInAttachments :one
SELECT count(*) FROM letter_in_attachments a
JOIN files f ON f.id = a.file_id AND f.org_id = a.org_id
WHERE a.org_id = $1 AND a.letter_in_id = $2 AND f.deleted_at IS NULL;

-- name: InsertLetterInAttachment :exec
INSERT INTO letter_in_attachments (letter_in_id, file_id, org_id) VALUES ($1, $2, $3);

-- name: DeleteLetterInAttachment :execrows
DELETE FROM letter_in_attachments WHERE org_id = $1 AND letter_in_id = $2 AND file_id = $3;

-- name: CountOpenDispositions :one
SELECT count(*) FROM dispositions
WHERE org_id = $1 AND letter_in_id = $2 AND deleted_at IS NULL AND status IN ('pending', 'dibaca');

-- name: CountUnfinishedDispositions :one
SELECT count(*) FROM dispositions
WHERE org_id = $1 AND letter_in_id = $2 AND deleted_at IS NULL AND status <> 'selesai';

-- name: ActiveUserName :one
SELECT full_name FROM users WHERE org_id = $1 AND id = $2 AND is_active AND deleted_at IS NULL;

-- name: InsertDisposition :one
INSERT INTO dispositions (org_id, letter_in_id, from_user_id, to_user_id, instruction, priority, due_date)
VALUES (@org_id, @letter_in_id, @from_user_id, @to_user_id, @instruction, @priority, @due_date)
RETURNING *;

-- name: LockDisposition :one
SELECT * FROM dispositions WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE;

-- name: UpdateDisposition :one
UPDATE dispositions SET status = @status, completed_at = @completed_at, note = COALESCE(sqlc.narg('note'), note)
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: ListDispositions :many
SELECT d.*, fu.full_name AS from_user_name, tu.full_name AS to_user_name, l.subject AS letter_subject
FROM dispositions d
JOIN users fu ON fu.id = d.from_user_id
JOIN users tu ON tu.id = d.to_user_id
JOIN letters_in l ON l.id = d.letter_in_id AND l.org_id = d.org_id
WHERE d.org_id = @org_id AND d.deleted_at IS NULL AND l.deleted_at IS NULL
  AND (sqlc.narg('id')::uuid IS NULL OR d.id = sqlc.narg('id'))
  AND (sqlc.narg('letter_in_id')::uuid IS NULL OR d.letter_in_id = sqlc.narg('letter_in_id'))
  AND (sqlc.narg('to_user_id')::uuid IS NULL OR d.to_user_id = sqlc.narg('to_user_id'))
  AND (sqlc.narg('status')::text IS NULL OR d.status = sqlc.narg('status'))
  AND (sqlc.narg('q')::text IS NULL OR d.instruction ILIKE '%' || sqlc.narg('q') || '%' OR l.subject ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'created_at' THEN d.created_at END ASC,
  CASE WHEN @sort::text = 'due_date' THEN d.due_date END ASC NULLS LAST,
  CASE WHEN @sort::text = '-due_date' THEN d.due_date END DESC NULLS LAST,
  d.created_at DESC, d.id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountDispositions :one
SELECT count(*)
FROM dispositions d
JOIN letters_in l ON l.id = d.letter_in_id AND l.org_id = d.org_id
WHERE d.org_id = @org_id AND d.deleted_at IS NULL AND l.deleted_at IS NULL
  AND (sqlc.narg('letter_in_id')::uuid IS NULL OR d.letter_in_id = sqlc.narg('letter_in_id'))
  AND (sqlc.narg('to_user_id')::uuid IS NULL OR d.to_user_id = sqlc.narg('to_user_id'))
  AND (sqlc.narg('status')::text IS NULL OR d.status = sqlc.narg('status'))
  AND (sqlc.narg('q')::text IS NULL OR d.instruction ILIKE '%' || sqlc.narg('q') || '%' OR l.subject ILIKE '%' || sqlc.narg('q') || '%');
