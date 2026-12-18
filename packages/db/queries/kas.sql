-- name: LockCash :exec
SELECT pg_advisory_xact_lock(hashtext(@key::text));

-- name: ListCashTransactions :many
-- Saldo berjalan dihitung pada SELURUH transaksi org (window function), lalu difilter: saldo benar pada halaman/filter apa pun.
WITH run AS (
  SELECT t.id, t.org_id, t.occurred_on, t.type, t.category, t.amount, t.description, t.source, t.donation_id,
         t.attachment_file_id, t.created_by, t.created_at, t.updated_at,
         (SUM(CASE t.type WHEN 'in' THEN t.amount ELSE -t.amount END)
            OVER (PARTITION BY t.org_id ORDER BY t.occurred_on, t.created_at, t.id))::bigint AS balance_after
  FROM masjid_cash_transactions t
  WHERE t.org_id = @org_id AND t.deleted_at IS NULL
)
SELECT * FROM run
WHERE (sqlc.narg('id')::uuid IS NULL OR id = sqlc.narg('id'))
  AND (sqlc.narg('from_date')::date IS NULL OR occurred_on >= sqlc.narg('from_date'))
  AND (sqlc.narg('to_date')::date IS NULL OR occurred_on <= sqlc.narg('to_date'))
  AND (sqlc.narg('type')::text IS NULL OR type = sqlc.narg('type'))
  AND (sqlc.narg('category')::text IS NULL OR category = sqlc.narg('category'))
  AND (sqlc.narg('q')::text IS NULL OR description ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'occurred_on' THEN occurred_on END ASC,
  CASE WHEN @sort::text = 'occurred_on' THEN created_at END ASC,
  CASE WHEN @sort::text = 'occurred_on' THEN id END ASC,
  CASE WHEN @sort::text = 'amount' THEN amount END ASC,
  CASE WHEN @sort::text = '-amount' THEN amount END DESC,
  occurred_on DESC, created_at DESC, id DESC
LIMIT @row_limit OFFSET @row_offset;

-- name: CountCashTransactions :one
SELECT count(*) FROM masjid_cash_transactions
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('from_date')::date IS NULL OR occurred_on >= sqlc.narg('from_date'))
  AND (sqlc.narg('to_date')::date IS NULL OR occurred_on <= sqlc.narg('to_date'))
  AND (sqlc.narg('type')::text IS NULL OR type = sqlc.narg('type'))
  AND (sqlc.narg('category')::text IS NULL OR category = sqlc.narg('category'))
  AND (sqlc.narg('q')::text IS NULL OR description ILIKE '%' || sqlc.narg('q') || '%');

-- name: GetCashTransactionForUpdate :one
SELECT * FROM masjid_cash_transactions WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL FOR UPDATE;

-- name: GetCashTransactionByDonationForUpdate :one
SELECT * FROM masjid_cash_transactions WHERE org_id = @org_id AND donation_id = @donation_id AND deleted_at IS NULL FOR UPDATE;

-- name: CreateCashTransaction :one
-- created_at = clock_timestamp(): bersama kunci advisory per org, urutan sisip = urutan kronologis.
INSERT INTO masjid_cash_transactions (org_id, occurred_on, type, category, amount, description, source, donation_id, attachment_file_id, created_by, created_at)
VALUES (@org_id, @occurred_on, @type, @category, @amount, @description, @source, @donation_id, @attachment_file_id, @created_by, clock_timestamp())
RETURNING *;

-- name: UpdateCashTransaction :one
UPDATE masjid_cash_transactions SET
  occurred_on        = COALESCE(sqlc.narg('occurred_on'), occurred_on),
  type               = COALESCE(sqlc.narg('type'), type),
  category           = COALESCE(sqlc.narg('category'), category),
  amount             = COALESCE(sqlc.narg('amount'), amount),
  description        = COALESCE(sqlc.narg('description'), description),
  attachment_file_id = COALESCE(sqlc.narg('attachment_file_id'), attachment_file_id)
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteCashTransaction :execrows
UPDATE masjid_cash_transactions SET deleted_at = now() WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: CashBalanceBefore :one
SELECT COALESCE(SUM(CASE type WHEN 'in' THEN amount ELSE -amount END), 0)::bigint
FROM masjid_cash_transactions
WHERE org_id = @org_id AND deleted_at IS NULL AND occurred_on < @before;

-- name: CashSummary :one
SELECT COALESCE(SUM(CASE type WHEN 'in' THEN amount ELSE -amount END), 0)::bigint AS balance,
       COALESCE(SUM(amount) FILTER (WHERE type = 'in' AND occurred_on BETWEEN @month_start AND @month_end), 0)::bigint AS month_in,
       COALESCE(SUM(amount) FILTER (WHERE type = 'out' AND occurred_on BETWEEN @month_start AND @month_end), 0)::bigint AS month_out
FROM masjid_cash_transactions
WHERE org_id = @org_id AND deleted_at IS NULL;

-- name: CashTotalsByCategory :many
SELECT type, category, SUM(amount)::bigint AS total
FROM masjid_cash_transactions
WHERE org_id = @org_id AND deleted_at IS NULL AND occurred_on BETWEEN @from_date AND @to_date
GROUP BY type, category
ORDER BY type ASC, total DESC, category;

-- name: GetFirstActiveUserByRole :one
SELECT id, full_name, signature_file_id FROM users
WHERE org_id = @org_id AND role = @role AND is_active AND deleted_at IS NULL
ORDER BY created_at, id LIMIT 1;

-- name: ListActiveUserIDsByRole :many
SELECT id FROM users WHERE org_id = @org_id AND role = @role AND is_active AND deleted_at IS NULL ORDER BY created_at, id;
