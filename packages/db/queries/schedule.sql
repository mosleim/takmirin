-- name: GetOrgTimezone :one
SELECT timezone FROM organization_settings WHERE org_id = $1;

-- name: LockScheduleDay :exec
SELECT pg_advisory_xact_lock(hashtext(@key::text));

-- name: GetActiveMemberName :one
SELECT full_name FROM members
WHERE org_id = @org_id AND id = @id AND status = 'active' AND deleted_at IS NULL;

-- name: ListSchedules :many
SELECT sqlc.embed(s), m.full_name AS member_name
FROM masjid_schedules s
LEFT JOIN members m ON m.id = s.member_id AND m.org_id = s.org_id
WHERE s.org_id = @org_id AND s.deleted_at IS NULL
  AND s.starts_at >= @from_ts AND s.starts_at < @to_ts
  AND (sqlc.narg('kind')::text IS NULL OR s.kind = sqlc.narg('kind'))
  AND (sqlc.narg('member_id')::uuid IS NULL OR s.member_id = sqlc.narg('member_id'))
  AND (sqlc.narg('q')::text IS NULL OR COALESCE(m.full_name, s.assignee_name, '') ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = '-starts_at' THEN s.starts_at END DESC,
  s.starts_at ASC, s.kind, s.id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountSchedules :one
SELECT count(*)
FROM masjid_schedules s
LEFT JOIN members m ON m.id = s.member_id AND m.org_id = s.org_id
WHERE s.org_id = @org_id AND s.deleted_at IS NULL
  AND s.starts_at >= @from_ts AND s.starts_at < @to_ts
  AND (sqlc.narg('kind')::text IS NULL OR s.kind = sqlc.narg('kind'))
  AND (sqlc.narg('member_id')::uuid IS NULL OR s.member_id = sqlc.narg('member_id'))
  AND (sqlc.narg('q')::text IS NULL OR COALESCE(m.full_name, s.assignee_name, '') ILIKE '%' || sqlc.narg('q') || '%');

-- name: GetSchedule :one
SELECT sqlc.embed(s), m.full_name AS member_name
FROM masjid_schedules s
LEFT JOIN members m ON m.id = s.member_id AND m.org_id = s.org_id
WHERE s.org_id = @org_id AND s.id = @id AND s.deleted_at IS NULL;

-- name: GetScheduleForUpdate :one
SELECT * FROM masjid_schedules
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL FOR UPDATE;

-- name: CreateSchedule :one
INSERT INTO masjid_schedules (org_id, starts_at, ends_at, kind, prayer, member_id, assignee_name, topic, notes, status)
VALUES (@org_id, @starts_at, @ends_at, @kind, @prayer, @member_id, @assignee_name, @topic, @notes, @status)
RETURNING *;

-- name: UpdateSchedule :one
UPDATE masjid_schedules SET
  starts_at      = @starts_at,
  ends_at        = @ends_at,
  kind           = @kind,
  prayer         = @prayer,
  member_id      = @member_id,
  assignee_name  = @assignee_name,
  topic          = @topic,
  notes          = @notes,
  status         = @status,
  h1_notified_at = CASE WHEN @reset_h1::boolean THEN NULL ELSE h1_notified_at END
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteSchedule :execrows
UPDATE masjid_schedules SET deleted_at = now()
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- Bentrok (a): slot yang sama sudah terisi.
-- name: FindScheduleSlotConflict :one
SELECT s.id, COALESCE(m.full_name, s.assignee_name, '')::text AS assignee
FROM masjid_schedules s
LEFT JOIN members m ON m.id = s.member_id AND m.org_id = s.org_id
WHERE s.org_id = @org_id AND s.deleted_at IS NULL AND s.status <> 'cancelled'
  AND s.starts_at = @starts_at AND s.kind = @kind AND s.prayer = @prayer
  AND s.id <> @exclude_id
LIMIT 1;

-- Bentrok (b): petugas yang sama, prayer berbeda, rentang waktu beririsan.
-- name: FindScheduleMemberConflict :one
SELECT s.id, s.prayer, s.kind
FROM masjid_schedules s
WHERE s.org_id = @org_id AND s.deleted_at IS NULL AND s.status <> 'cancelled'
  AND s.member_id = @member_id AND s.prayer <> @prayer
  AND s.starts_at < @ends_at AND s.ends_at > @starts_at
  AND s.id <> @exclude_id
LIMIT 1;

-- name: CreateScheduleChange :one
INSERT INTO masjid_schedule_changes (org_id, schedule_id, from_member_id, from_name, to_member_id, to_name, reason, changed_by)
VALUES (@org_id, @schedule_id, @from_member_id, @from_name, @to_member_id, @to_name, @reason, @changed_by)
RETURNING *;

-- name: GetUserIDByMember :one
SELECT id FROM users
WHERE org_id = @org_id AND member_id = @member_id AND is_active AND deleted_at IS NULL
ORDER BY created_at LIMIT 1;

-- name: GetScheduleRecap :many
SELECT s.member_id,
       COALESCE(m.full_name, s.assignee_name, '')::text AS name,
       (count(*) FILTER (WHERE s.kind = 'imam'))::int AS imam_count,
       (count(*) FILTER (WHERE s.kind = 'khatib'))::int AS khatib_count,
       count(*)::int AS total
FROM masjid_schedules s
LEFT JOIN members m ON m.id = s.member_id AND m.org_id = s.org_id
WHERE s.org_id = @org_id AND s.deleted_at IS NULL AND s.status = 'scheduled'
  AND s.starts_at >= @from_ts AND s.starts_at < @to_ts
GROUP BY s.member_id, COALESCE(m.full_name, s.assignee_name, '')
ORDER BY count(*) DESC, COALESCE(m.full_name, s.assignee_name, ''), s.member_id;

-- name: ListPublicSchedules :many
SELECT s.starts_at, s.ends_at, s.kind, s.prayer, s.topic,
       COALESCE(m.full_name, s.assignee_name, '')::text AS assignee_name
FROM masjid_schedules s
LEFT JOIN members m ON m.id = s.member_id AND m.org_id = s.org_id
WHERE s.org_id = @org_id AND s.deleted_at IS NULL AND s.status = 'scheduled'
  AND s.starts_at >= @from_ts AND s.starts_at < @to_ts
ORDER BY s.starts_at, s.kind, s.id;

-- Job H-1.
-- name: ListMasjidOrgs :many
SELECT s.org_id, s.timezone
FROM organization_settings s
JOIN organizations o ON o.id = s.org_id AND o.deleted_at IS NULL
WHERE 'masjid' = ANY(s.enabled_modules);

-- name: ListSchedulesForH1 :many
SELECT * FROM masjid_schedules
WHERE org_id = @org_id AND deleted_at IS NULL AND status = 'scheduled'
  AND h1_notified_at IS NULL AND member_id IS NOT NULL
  AND starts_at >= @from_ts AND starts_at < @to_ts
ORDER BY starts_at, id
FOR UPDATE SKIP LOCKED;

-- name: MarkScheduleH1Notified :exec
UPDATE masjid_schedules SET h1_notified_at = @at WHERE org_id = @org_id AND id = @id;
