-- name: ListKajian :many
SELECT * FROM masjid_kajian
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('from_ts')::timestamptz IS NULL OR starts_at >= sqlc.narg('from_ts'))
  AND (sqlc.narg('to_ts')::timestamptz IS NULL OR starts_at < sqlc.narg('to_ts'))
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('q')::text IS NULL OR title ILIKE '%' || sqlc.narg('q') || '%' OR speaker_name ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'starts_at' THEN starts_at END ASC,
  CASE WHEN @sort::text = 'title' THEN title END ASC,
  CASE WHEN @sort::text = '-title' THEN title END DESC,
  starts_at DESC, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountKajian :one
SELECT count(*) FROM masjid_kajian
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('from_ts')::timestamptz IS NULL OR starts_at >= sqlc.narg('from_ts'))
  AND (sqlc.narg('to_ts')::timestamptz IS NULL OR starts_at < sqlc.narg('to_ts'))
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('q')::text IS NULL OR title ILIKE '%' || sqlc.narg('q') || '%' OR speaker_name ILIKE '%' || sqlc.narg('q') || '%');

-- name: GetKajian :one
SELECT * FROM masjid_kajian WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: GetKajianForUpdate :one
SELECT * FROM masjid_kajian WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL FOR UPDATE;

-- name: CreateKajian :one
INSERT INTO masjid_kajian (org_id, title, speaker_name, speaker_member_id, category, starts_at, ends_at, location, description, status)
VALUES (@org_id, @title, @speaker_name, @speaker_member_id, @category, @starts_at, @ends_at, @location, @description, @status)
RETURNING *;

-- name: UpdateKajian :one
UPDATE masjid_kajian SET
  title             = COALESCE(sqlc.narg('title'), title),
  speaker_name      = COALESCE(sqlc.narg('speaker_name'), speaker_name),
  speaker_member_id = COALESCE(sqlc.narg('speaker_member_id'), speaker_member_id),
  category          = COALESCE(sqlc.narg('category'), category),
  starts_at         = COALESCE(sqlc.narg('starts_at'), starts_at),
  ends_at           = COALESCE(sqlc.narg('ends_at'), ends_at),
  location          = COALESCE(sqlc.narg('location'), location),
  description       = COALESCE(sqlc.narg('description'), description),
  status            = COALESCE(sqlc.narg('status'), status)
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteKajian :execrows
UPDATE masjid_kajian SET deleted_at = now() WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: SetKajianPoster :one
UPDATE masjid_kajian SET poster_file_id = @poster_file_id
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SetKajianAttendance :one
UPDATE masjid_kajian SET attendance_count = @attendance_count, attendance_notes = @attendance_notes, status = 'done'
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: ListKajianMaterials :many
SELECT mm.kajian_id, mm.file_id, mm.title
FROM masjid_kajian_materials mm
JOIN files f ON f.id = mm.file_id AND f.deleted_at IS NULL
WHERE mm.org_id = @org_id AND mm.kajian_id = ANY(@kajian_ids::uuid[])
ORDER BY mm.created_at, mm.file_id;

-- name: CountKajianMaterials :one
SELECT count(*) FROM masjid_kajian_materials mm
JOIN files f ON f.id = mm.file_id AND f.deleted_at IS NULL
WHERE mm.org_id = @org_id AND mm.kajian_id = @kajian_id;

-- name: AddKajianMaterial :exec
INSERT INTO masjid_kajian_materials (kajian_id, file_id, title, org_id) VALUES (@kajian_id, @file_id, @title, @org_id);

-- name: RemoveKajianMaterial :execrows
DELETE FROM masjid_kajian_materials WHERE org_id = @org_id AND kajian_id = @kajian_id AND file_id = @file_id;

-- name: ListPublicKajianUpcoming :many
SELECT * FROM masjid_kajian
WHERE org_id = @org_id AND deleted_at IS NULL AND status = 'scheduled' AND COALESCE(ends_at, starts_at) >= now()
ORDER BY starts_at, id;

-- name: ListPublicKajianDone :many
SELECT * FROM masjid_kajian
WHERE org_id = @org_id AND deleted_at IS NULL AND status = 'done'
ORDER BY starts_at DESC, id
LIMIT 20;
