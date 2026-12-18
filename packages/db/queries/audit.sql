-- name: ListAuditLogs :many
SELECT * FROM audit_logs
WHERE org_id = @org_id
  AND (sqlc.narg('entity_type')::text IS NULL OR entity_type = sqlc.narg('entity_type'))
  AND (sqlc.narg('entity_id')::uuid IS NULL OR entity_id = sqlc.narg('entity_id'))
  AND (sqlc.narg('actor_user_id')::uuid IS NULL OR actor_user_id = sqlc.narg('actor_user_id'))
  AND (sqlc.narg('action')::text IS NULL OR action = sqlc.narg('action'))
  AND (sqlc.narg('from_ts')::timestamptz IS NULL OR created_at >= sqlc.narg('from_ts'))
  AND (sqlc.narg('to_ts')::timestamptz IS NULL OR created_at < sqlc.narg('to_ts'))
  AND (sqlc.narg('q')::text IS NULL OR summary ILIKE '%' || sqlc.narg('q') || '%' OR actor_name ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'created_at' THEN created_at END ASC,
  created_at DESC, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountAuditLogs :one
SELECT count(*) FROM audit_logs
WHERE org_id = @org_id
  AND (sqlc.narg('entity_type')::text IS NULL OR entity_type = sqlc.narg('entity_type'))
  AND (sqlc.narg('entity_id')::uuid IS NULL OR entity_id = sqlc.narg('entity_id'))
  AND (sqlc.narg('actor_user_id')::uuid IS NULL OR actor_user_id = sqlc.narg('actor_user_id'))
  AND (sqlc.narg('action')::text IS NULL OR action = sqlc.narg('action'))
  AND (sqlc.narg('from_ts')::timestamptz IS NULL OR created_at >= sqlc.narg('from_ts'))
  AND (sqlc.narg('to_ts')::timestamptz IS NULL OR created_at < sqlc.narg('to_ts'))
  AND (sqlc.narg('q')::text IS NULL OR summary ILIKE '%' || sqlc.narg('q') || '%' OR actor_name ILIKE '%' || sqlc.narg('q') || '%');
