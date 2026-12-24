-- name: CreateOrganization :one
INSERT INTO organizations (name, short_name, slug, kind, address)
VALUES (@name, @short_name, @slug, @kind, @address)
RETURNING *;

-- name: GetOrganizationBySlug :one
SELECT * FROM organizations WHERE slug = $1 AND deleted_at IS NULL;

-- name: GetOrganization :one
SELECT o.*, s.logo_file_id AS logo_file_id
FROM organizations o
LEFT JOIN organization_settings s ON s.org_id = o.id
WHERE o.id = $1 AND o.deleted_at IS NULL;

-- name: UpdateOrganization :one
UPDATE organizations SET
  name       = COALESCE(sqlc.narg('name'), name),
  short_name = COALESCE(sqlc.narg('short_name'), short_name),
  address    = COALESCE(sqlc.narg('address'), address),
  phone      = COALESCE(sqlc.narg('phone'), phone),
  email      = COALESCE(sqlc.narg('email'), email),
  website    = COALESCE(sqlc.narg('website'), website)
WHERE id = @id AND deleted_at IS NULL
RETURNING *;

-- name: EnsureOrgSettings :exec
INSERT INTO organization_settings (org_id, enabled_modules)
VALUES (@org_id, @enabled_modules)
ON CONFLICT (org_id) DO NOTHING;

-- name: GetOrganizationSettings :one
SELECT * FROM organization_settings WHERE org_id = $1;

-- name: UpdateOrganizationSettings :one
UPDATE organization_settings SET
  timezone             = COALESCE(sqlc.narg('timezone'), timezone),
  logo_file_id         = CASE WHEN @set_logo::boolean THEN sqlc.narg('logo_file_id')::uuid ELSE logo_file_id END,
  kop_lines            = COALESCE(sqlc.narg('kop_lines')::text[], kop_lines),
  kop_show_logo        = COALESCE(sqlc.narg('kop_show_logo'), kop_show_logo),
  letter_number_format = COALESCE(sqlc.narg('letter_number_format'), letter_number_format),
  letter_number_scope  = COALESCE(sqlc.narg('letter_number_scope'), letter_number_scope),
  letter_number_reset  = COALESCE(sqlc.narg('letter_number_reset'), letter_number_reset),
  ramadan_ranges       = COALESCE(sqlc.narg('ramadan_ranges')::jsonb, ramadan_ranges),
  masjid_cash_public   = COALESCE(sqlc.narg('masjid_cash_public'), masjid_cash_public),
  public_site_enabled  = COALESCE(sqlc.narg('public_site_enabled'), public_site_enabled)
WHERE org_id = @org_id
RETURNING *;

-- name: GetEnabledModules :one
SELECT enabled_modules FROM organization_settings WHERE org_id = $1;

-- name: SetEnabledModules :one
UPDATE organization_settings SET enabled_modules = @enabled_modules WHERE org_id = @org_id
RETURNING enabled_modules;

-- name: GetOrganizationSettingsForUpdate :one
SELECT * FROM organization_settings WHERE org_id = $1 FOR UPDATE;

-- name: ListActiveOrganizations :many
SELECT * FROM organizations WHERE deleted_at IS NULL ORDER BY created_at, slug;

-- name: DisableOrganization :one
UPDATE organizations SET deleted_at = now() WHERE slug = $1 AND deleted_at IS NULL RETURNING id;

-- name: ListPlatformOrganizations :many
-- Lintas organisasi: hanya untuk API platform (pengelola layanan).
SELECT o.id, o.slug, o.name, o.kind, o.created_at, o.access, o.access_until, count(u.id) AS user_count
FROM organizations o
LEFT JOIN users u ON u.org_id = o.id AND u.deleted_at IS NULL
WHERE o.deleted_at IS NULL
GROUP BY o.id
ORDER BY o.created_at DESC, o.id;

-- name: LockOrganizationAccess :one
SELECT id, access, access_until, access_pay_url FROM organizations
WHERE slug = $1 AND deleted_at IS NULL FOR UPDATE;

-- name: SetOrganizationAccess :exec
UPDATE organizations SET access = @access, access_until = sqlc.narg('access_until'), access_pay_url = @access_pay_url
WHERE id = @id;

-- name: GetOrganizationAccess :one
SELECT access, access_until, access_pay_url FROM organizations WHERE id = $1 AND deleted_at IS NULL;

-- name: GetOrganizationAccessBySlug :one
SELECT access, access_until, access_pay_url FROM organizations WHERE slug = $1 AND deleted_at IS NULL;
