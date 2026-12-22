-- name: ListPeriods :many
SELECT * FROM periods
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR name ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'name' THEN name END ASC,
  CASE WHEN @sort::text = '-name' THEN name END DESC,
  CASE WHEN @sort::text = 'start_date' THEN start_date END ASC,
  start_date DESC, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountPeriods :one
SELECT count(*) FROM periods
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR name ILIKE '%' || sqlc.narg('q') || '%');

-- name: GetPeriod :one
SELECT * FROM periods WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: LockPeriod :one
SELECT * FROM periods WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE;

-- name: GetOrgActivePeriod :one
SELECT * FROM periods WHERE org_id = $1 AND is_active AND deleted_at IS NULL;

-- name: CreatePeriod :one
INSERT INTO periods (org_id, name, start_date, end_date)
VALUES (@org_id, @name, @start_date, @end_date)
RETURNING *;

-- name: UpdatePeriod :one
UPDATE periods SET name = @name, start_date = @start_date, end_date = @end_date
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeletePeriod :execrows
UPDATE periods SET deleted_at = now(), is_active = false
WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: DeactivateOtherPeriods :exec
UPDATE periods SET is_active = false
WHERE org_id = @org_id AND id <> @id AND is_active AND deleted_at IS NULL;

-- name: SetPeriodActive :one
UPDATE periods SET is_active = true
WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL
RETURNING *;

-- name: CountPeriodPositions :one
SELECT count(*) FROM positions WHERE org_id = $1 AND period_id = $2 AND deleted_at IS NULL;

-- name: ListPositionsByPeriod :many
SELECT * FROM positions
WHERE org_id = $1 AND period_id = $2 AND deleted_at IS NULL
ORDER BY sort_order, title, id;

-- name: ListPositionsPage :many
SELECT * FROM positions
WHERE org_id = @org_id AND period_id = @period_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR title ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'title' THEN title END ASC,
  CASE WHEN @sort::text = '-title' THEN title END DESC,
  CASE WHEN @sort::text = '-sort_order' THEN sort_order END DESC,
  sort_order, title, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountPositionsPage :one
SELECT count(*) FROM positions
WHERE org_id = @org_id AND period_id = @period_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR title ILIKE '%' || sqlc.narg('q') || '%');

-- name: GetPosition :one
SELECT * FROM positions WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: CreatePosition :one
INSERT INTO positions (org_id, period_id, parent_id, title, description, sort_order, category)
VALUES (@org_id, @period_id, @parent_id, @title, @description, @sort_order, @category)
RETURNING *;

-- name: UpdatePosition :one
UPDATE positions SET parent_id = @parent_id, title = @title, description = @description, sort_order = @sort_order, category = @category
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeletePosition :execrows
UPDATE positions SET deleted_at = now()
WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: CountPositionChildren :one
SELECT count(*) FROM positions WHERE org_id = $1 AND parent_id = $2 AND deleted_at IS NULL;

-- name: CountPositionActiveAssignments :one
SELECT count(*) FROM position_assignments
WHERE org_id = $1 AND position_id = $2 AND deleted_at IS NULL AND (end_date IS NULL OR end_date >= CURRENT_DATE);

-- name: ListHoldersByPeriod :many
SELECT pa.id AS assignment_id, pa.position_id, pa.member_id, pa.start_date, pa.end_date,
       m.full_name, m.photo_file_id
FROM position_assignments pa
JOIN positions p ON p.id = pa.position_id AND p.org_id = pa.org_id
JOIN members m ON m.id = pa.member_id AND m.org_id = pa.org_id
WHERE pa.org_id = $1 AND p.period_id = $2 AND p.deleted_at IS NULL
  AND pa.deleted_at IS NULL AND m.deleted_at IS NULL
  AND (pa.end_date IS NULL OR pa.end_date >= CURRENT_DATE)
ORDER BY pa.start_date, m.full_name, pa.id;

-- name: GetAssignment :one
SELECT * FROM position_assignments WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: CreateAssignment :one
INSERT INTO position_assignments (org_id, position_id, member_id, start_date, end_date)
VALUES (@org_id, @position_id, @member_id, @start_date, @end_date)
RETURNING *;

-- name: UpdateAssignment :one
UPDATE position_assignments SET start_date = @start_date, end_date = @end_date
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteAssignment :execrows
UPDATE position_assignments SET deleted_at = now()
WHERE org_id = $1 AND id = $2 AND deleted_at IS NULL;

-- name: ActiveAssignmentExists :one
SELECT EXISTS (
  SELECT 1 FROM position_assignments
  WHERE org_id = @org_id AND position_id = @position_id AND member_id = @member_id AND deleted_at IS NULL
    AND (end_date IS NULL OR end_date >= CURRENT_DATE)
    AND id <> @exclude_id
);
