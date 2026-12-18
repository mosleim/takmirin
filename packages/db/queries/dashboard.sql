-- name: DashLettersInNew :one
SELECT count(*)::int FROM letters_in
WHERE org_id = @org_id AND deleted_at IS NULL AND status = 'baru';

-- name: DashLettersOutPendingReview :one
SELECT count(*)::int FROM letters_out
WHERE org_id = @org_id AND deleted_at IS NULL AND status = 'review';

-- Dokumen yang tiba giliran user: dokumen signing, tanda tangan user pending, dan tidak ada langkah sebelumnya yang masih pending.
-- name: DashMyPendingSignatures :one
SELECT count(*)::int
FROM document_signatures s
JOIN documents d ON d.id = s.document_id AND d.org_id = s.org_id
WHERE s.org_id = @org_id AND s.signer_user_id = @user_id AND s.status = 'pending'
  AND d.deleted_at IS NULL AND d.status = 'signing'
  AND NOT EXISTS (
    SELECT 1 FROM document_signatures p
    WHERE p.document_id = s.document_id AND p.org_id = s.org_id AND p.status = 'pending' AND p.step_order < s.step_order);

-- name: DashMyPendingDispositions :one
SELECT count(*)::int
FROM dispositions x
JOIN letters_in l ON l.id = x.letter_in_id AND l.org_id = x.org_id
WHERE x.org_id = @org_id AND x.to_user_id = @user_id AND x.deleted_at IS NULL AND l.deleted_at IS NULL
  AND x.status IN ('pending', 'dibaca');

-- name: DashUpcomingSchedules :many
SELECT s.id, s.starts_at, s.kind, s.prayer, COALESCE(m.full_name, s.assignee_name)::text AS assignee_name
FROM masjid_schedules s
LEFT JOIN members m ON m.id = s.member_id AND m.org_id = s.org_id
WHERE s.org_id = @org_id AND s.deleted_at IS NULL AND s.status = 'scheduled'
  AND s.starts_at >= @from_ts AND s.starts_at < @to_ts
ORDER BY s.starts_at, s.id
LIMIT 20;

-- name: DashUpcomingKajian :many
SELECT id, title, speaker_name, starts_at
FROM masjid_kajian
WHERE org_id = @org_id AND deleted_at IS NULL AND status = 'scheduled' AND starts_at >= @from_ts
ORDER BY starts_at, id
LIMIT 3;

-- name: DashCashBalance :one
SELECT COALESCE(SUM(CASE type WHEN 'in' THEN amount ELSE -amount END), 0)::bigint
FROM masjid_cash_transactions
WHERE org_id = @org_id AND deleted_at IS NULL;

-- name: DashRecentActivity :many
SELECT id, actor_name, action, entity_type, summary, created_at
FROM audit_logs
WHERE org_id = @org_id
ORDER BY created_at DESC, id
LIMIT 10;
