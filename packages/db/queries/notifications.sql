-- name: ListNotifications :many
SELECT * FROM notifications
WHERE org_id = @org_id AND user_id = @user_id
  AND (NOT @unread_only::boolean OR read_at IS NULL)
ORDER BY created_at DESC, id DESC
LIMIT @row_limit OFFSET @row_offset;

-- name: CountNotifications :one
SELECT count(*) FROM notifications
WHERE org_id = @org_id AND user_id = @user_id
  AND (NOT @unread_only::boolean OR read_at IS NULL);

-- name: MarkNotificationRead :one
UPDATE notifications SET read_at = COALESCE(read_at, now())
WHERE org_id = @org_id AND user_id = @user_id AND id = @id
RETURNING *;

-- name: MarkAllNotificationsRead :execrows
UPDATE notifications SET read_at = now()
WHERE org_id = @org_id AND user_id = @user_id AND read_at IS NULL;

-- name: UpsertPushSubscription :one
INSERT INTO push_subscriptions (org_id, user_id, endpoint, p256dh, auth, user_agent)
VALUES (@org_id, @user_id, @endpoint, @p256dh, @auth, @user_agent)
ON CONFLICT (endpoint) DO UPDATE SET
  org_id = EXCLUDED.org_id, user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh,
  auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent, deleted_at = NULL
RETURNING *;

-- name: SoftDeletePushSubscriptionByEndpoint :execrows
UPDATE push_subscriptions SET deleted_at = now()
WHERE org_id = @org_id AND user_id = @user_id AND endpoint = @endpoint AND deleted_at IS NULL;

-- name: ListActivePushSubscriptions :many
SELECT * FROM push_subscriptions
WHERE org_id = @org_id AND user_id = @user_id AND deleted_at IS NULL
ORDER BY created_at;

-- name: SoftDeletePushSubscription :exec
UPDATE push_subscriptions SET deleted_at = now() WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: NotificationExists :one
SELECT EXISTS (SELECT 1 FROM notifications WHERE org_id = @org_id AND id = @id);
