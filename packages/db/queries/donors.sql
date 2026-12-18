-- name: ListDonors :many
SELECT * FROM masjid_donors
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR name ILIKE '%' || sqlc.narg('q') || '%' OR phone ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = '-name' THEN name END DESC,
  CASE WHEN @sort::text = 'created_at' THEN created_at END ASC,
  CASE WHEN @sort::text = '-created_at' THEN created_at END DESC,
  name, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountDonors :one
SELECT count(*) FROM masjid_donors
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR name ILIKE '%' || sqlc.narg('q') || '%' OR phone ILIKE '%' || sqlc.narg('q') || '%');

-- name: GetDonor :one
SELECT * FROM masjid_donors WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: GetDonorForUpdate :one
SELECT * FROM masjid_donors WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL FOR UPDATE;

-- name: CreateDonor :one
INSERT INTO masjid_donors (org_id, name, phone, email, address, is_anonymous, notes)
VALUES (@org_id, @name, @phone, @email, @address, @is_anonymous, @notes)
RETURNING *;

-- name: UpdateDonor :one
UPDATE masjid_donors SET
  name         = COALESCE(sqlc.narg('name'), name),
  phone        = COALESCE(sqlc.narg('phone'), phone),
  email        = COALESCE(sqlc.narg('email'), email),
  address      = COALESCE(sqlc.narg('address'), address),
  is_anonymous = COALESCE(sqlc.narg('is_anonymous'), is_anonymous),
  notes        = COALESCE(sqlc.narg('notes'), notes)
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteDonor :execrows
UPDATE masjid_donors SET deleted_at = now() WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: CountPendingDonationsOfDonor :one
SELECT count(*) FROM masjid_donations WHERE org_id = @org_id AND donor_id = @donor_id AND status = 'pending' AND deleted_at IS NULL;

-- name: ListDonations :many
SELECT * FROM masjid_donations
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('purpose')::text IS NULL OR purpose = sqlc.narg('purpose'))
  AND (sqlc.narg('donor_id')::uuid IS NULL OR donor_id = sqlc.narg('donor_id'))
  AND (sqlc.narg('from_date')::date IS NULL OR COALESCE(received_on, due_on, created_at::date) >= sqlc.narg('from_date'))
  AND (sqlc.narg('to_date')::date IS NULL OR COALESCE(received_on, due_on, created_at::date) <= sqlc.narg('to_date'))
  AND (sqlc.narg('q')::text IS NULL OR donor_name ILIKE '%' || sqlc.narg('q') || '%' OR receipt_no ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'amount' THEN amount END ASC,
  CASE WHEN @sort::text = '-amount' THEN amount END DESC,
  CASE WHEN @sort::text = 'received_on' THEN received_on END ASC,
  COALESCE(received_on, due_on, created_at::date) DESC, created_at DESC, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountDonations :one
SELECT count(*) FROM masjid_donations
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('purpose')::text IS NULL OR purpose = sqlc.narg('purpose'))
  AND (sqlc.narg('donor_id')::uuid IS NULL OR donor_id = sqlc.narg('donor_id'))
  AND (sqlc.narg('from_date')::date IS NULL OR COALESCE(received_on, due_on, created_at::date) >= sqlc.narg('from_date'))
  AND (sqlc.narg('to_date')::date IS NULL OR COALESCE(received_on, due_on, created_at::date) <= sqlc.narg('to_date'))
  AND (sqlc.narg('q')::text IS NULL OR donor_name ILIKE '%' || sqlc.narg('q') || '%' OR receipt_no ILIKE '%' || sqlc.narg('q') || '%');

-- name: GetDonation :one
SELECT * FROM masjid_donations WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: GetDonationForUpdate :one
SELECT * FROM masjid_donations WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL FOR UPDATE;

-- name: CreateDonation :one
INSERT INTO masjid_donations (org_id, donor_id, donor_name, amount, due_on, method, purpose, is_anonymous, note, plan_id)
VALUES (@org_id, @donor_id, @donor_name, @amount, @due_on, @method, @purpose, @is_anonymous, @note, @plan_id)
RETURNING *;

-- name: UpdateDonation :one
UPDATE masjid_donations SET
  donor_id     = COALESCE(sqlc.narg('donor_id'), donor_id),
  donor_name   = COALESCE(sqlc.narg('donor_name'), donor_name),
  amount       = COALESCE(sqlc.narg('amount'), amount),
  received_on  = COALESCE(sqlc.narg('received_on'), received_on),
  due_on       = COALESCE(sqlc.narg('due_on'), due_on),
  method       = COALESCE(sqlc.narg('method'), method),
  purpose      = COALESCE(sqlc.narg('purpose'), purpose),
  is_anonymous = COALESCE(sqlc.narg('is_anonymous'), is_anonymous),
  note         = COALESCE(sqlc.narg('note'), note)
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: MarkDonationReceived :one
UPDATE masjid_donations SET status = 'received', received_on = @received_on, receipt_no = @receipt_no, cash_transaction_id = @cash_transaction_id
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: MarkDonationCancelled :one
UPDATE masjid_donations SET status = 'cancelled' WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL RETURNING *;

-- name: SoftDeleteDonation :execrows
UPDATE masjid_donations SET deleted_at = now() WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: ListDonationPlans :many
SELECT p.*, d.name AS donor_name, d.is_anonymous AS donor_is_anonymous
FROM masjid_donation_plans p
JOIN masjid_donors d ON d.id = p.donor_id AND d.org_id = p.org_id
WHERE p.org_id = @org_id AND p.deleted_at IS NULL
  AND (sqlc.narg('donor_id')::uuid IS NULL OR p.donor_id = sqlc.narg('donor_id'))
  AND (sqlc.narg('q')::text IS NULL OR d.name ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY p.is_active DESC, d.name, p.created_at DESC, p.id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountDonationPlans :one
SELECT count(*)
FROM masjid_donation_plans p
JOIN masjid_donors d ON d.id = p.donor_id AND d.org_id = p.org_id
WHERE p.org_id = @org_id AND p.deleted_at IS NULL
  AND (sqlc.narg('donor_id')::uuid IS NULL OR p.donor_id = sqlc.narg('donor_id'))
  AND (sqlc.narg('q')::text IS NULL OR d.name ILIKE '%' || sqlc.narg('q') || '%');

-- name: GetDonationPlan :one
SELECT p.*, d.name AS donor_name, d.is_anonymous AS donor_is_anonymous
FROM masjid_donation_plans p
JOIN masjid_donors d ON d.id = p.donor_id AND d.org_id = p.org_id
WHERE p.org_id = @org_id AND p.id = @id AND p.deleted_at IS NULL;

-- name: GetDonationPlanForUpdate :one
SELECT * FROM masjid_donation_plans WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL FOR UPDATE;

-- name: CreateDonationPlan :one
INSERT INTO masjid_donation_plans (org_id, donor_id, amount, frequency, day_of_week, day_of_month, start_on, end_on, purpose, is_active)
VALUES (@org_id, @donor_id, @amount, @frequency, @day_of_week, @day_of_month, @start_on, @end_on, @purpose, @is_active)
RETURNING *;

-- name: UpdateDonationPlan :one
UPDATE masjid_donation_plans SET
  donor_id     = @donor_id,
  amount       = @amount,
  frequency    = @frequency,
  day_of_week  = @day_of_week,
  day_of_month = @day_of_month,
  start_on     = @start_on,
  end_on       = @end_on,
  purpose      = @purpose,
  is_active    = @is_active
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteDonationPlan :execrows
UPDATE masjid_donation_plans SET deleted_at = now() WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: ListActivePlansForJob :many
SELECT p.*, d.name AS donor_name, d.is_anonymous AS donor_is_anonymous
FROM masjid_donation_plans p
JOIN masjid_donors d ON d.id = p.donor_id AND d.org_id = p.org_id AND d.deleted_at IS NULL
WHERE p.org_id = @org_id AND p.deleted_at IS NULL AND p.is_active AND p.start_on <= @today
ORDER BY p.created_at, p.id
FOR UPDATE OF p;

-- name: CountPendingDonationsOfPlan :one
SELECT count(*) FROM masjid_donations WHERE org_id = @org_id AND plan_id = @plan_id AND status = 'pending' AND deleted_at IS NULL;

-- name: CreatePlanDonation :execrows
INSERT INTO masjid_donations (org_id, donor_id, donor_name, amount, due_on, method, purpose, is_anonymous, plan_id)
VALUES (@org_id, @donor_id, @donor_name, @amount, @due_on, 'tunai', @purpose, @is_anonymous, @plan_id)
ON CONFLICT (plan_id, due_on) WHERE plan_id IS NOT NULL DO NOTHING;

-- name: SetPlanLastGenerated :exec
UPDATE masjid_donation_plans SET last_generated_on = @last_generated_on WHERE id = @id AND org_id = @org_id;
