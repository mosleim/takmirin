-- name: ListMembers :many
SELECT * FROM members
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('gender')::text IS NULL OR gender = sqlc.narg('gender'))
  AND (sqlc.narg('q')::text IS NULL OR full_name ILIKE '%' || sqlc.narg('q') || '%'
       OR (@include_contact::boolean AND (member_no ILIKE '%' || sqlc.narg('q') || '%' OR phone ILIKE '%' || sqlc.narg('q') || '%')))
ORDER BY
  CASE WHEN @sort::text = '-full_name' THEN full_name END DESC,
  CASE WHEN @sort::text = 'created_at' THEN created_at END ASC,
  CASE WHEN @sort::text = '-created_at' THEN created_at END DESC,
  full_name, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountMembers :one
SELECT count(*) FROM members
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('gender')::text IS NULL OR gender = sqlc.narg('gender'))
  AND (sqlc.narg('q')::text IS NULL OR full_name ILIKE '%' || sqlc.narg('q') || '%'
       OR (@include_contact::boolean AND (member_no ILIKE '%' || sqlc.narg('q') || '%' OR phone ILIKE '%' || sqlc.narg('q') || '%')));

-- name: GetMember :one
SELECT * FROM members WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: LockMember :one
SELECT * FROM members WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE;

-- name: CreateMember :one
INSERT INTO members (org_id, member_no, full_name, gender, birth_date, phone, email, address, join_date, status, notes)
VALUES (@org_id, @member_no, @full_name, @gender, @birth_date, @phone, @email, @address, @join_date, @status, @notes)
RETURNING *;

-- name: UpdateMember :one
UPDATE members SET member_no = @member_no, full_name = @full_name, gender = @gender, birth_date = @birth_date,
  phone = @phone, email = @email, address = @address, join_date = @join_date, status = @status, notes = @notes
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SetMemberPhoto :one
UPDATE members SET photo_file_id = @photo_file_id
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteMember :execrows
UPDATE members SET deleted_at = now()
WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: CountMemberActiveAssignments :one
SELECT count(*) FROM position_assignments pa
JOIN positions p ON p.id = pa.position_id AND p.org_id = pa.org_id
WHERE pa.org_id = $1 AND pa.member_id = $2 AND pa.deleted_at IS NULL AND p.deleted_at IS NULL
  AND (pa.end_date IS NULL OR pa.end_date >= CURRENT_DATE);

-- name: CountMemberActiveUsers :one
SELECT count(*) FROM users WHERE org_id = $1 AND member_id = $2 AND is_active AND deleted_at IS NULL;

-- name: ListMemberPositions :many
SELECT pa.member_id, p.id AS position_id, p.title
FROM position_assignments pa
JOIN positions p ON p.id = pa.position_id AND p.org_id = pa.org_id
WHERE pa.org_id = @org_id AND pa.member_id = ANY(@member_ids::uuid[]) AND pa.deleted_at IS NULL AND p.deleted_at IS NULL
  AND (pa.end_date IS NULL OR pa.end_date >= CURRENT_DATE)
ORDER BY p.sort_order, p.title, p.id;

-- name: ListMemberDedupKeys :many
SELECT member_no, full_name, phone FROM members WHERE org_id = $1 AND deleted_at IS NULL;
