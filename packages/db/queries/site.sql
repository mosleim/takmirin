-- name: ListPages :many
SELECT * FROM public_pages
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR title ILIKE '%' || sqlc.narg('q') || '%' OR slug ILIKE '%' || sqlc.narg('q') || '%')
ORDER BY
  CASE WHEN @sort::text = 'title' THEN title END ASC,
  CASE WHEN @sort::text = '-title' THEN title END DESC,
  CASE WHEN @sort::text = 'slug' THEN slug END ASC,
  CASE WHEN @sort::text = '-slug' THEN slug END DESC,
  CASE WHEN @sort::text = 'created_at' THEN created_at END ASC,
  CASE WHEN @sort::text = '-created_at' THEN created_at END DESC,
  sort_order, title, id
LIMIT @row_limit OFFSET @row_offset;

-- name: CountPages :one
SELECT count(*) FROM public_pages
WHERE org_id = @org_id AND deleted_at IS NULL
  AND (sqlc.narg('q')::text IS NULL OR title ILIKE '%' || sqlc.narg('q') || '%' OR slug ILIKE '%' || sqlc.narg('q') || '%');

-- name: GetPage :one
SELECT * FROM public_pages WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: GetPageForUpdate :one
SELECT * FROM public_pages WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL FOR UPDATE;

-- name: CreatePage :one
INSERT INTO public_pages (org_id, slug, title, content_md, is_published, show_in_nav, sort_order, published_at, created_by)
VALUES (@org_id, @slug, @title, @content_md, @is_published, @show_in_nav,
        -- tanpa sort_order eksplisit: halaman baru ditaruh paling akhir (maks + 1), bukan paling atas
        COALESCE(sqlc.narg('sort_order')::int, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM public_pages WHERE org_id = @org_id AND deleted_at IS NULL)),
        CASE WHEN @is_published::boolean THEN now() END, @created_by)
RETURNING *;

-- name: UpdatePage :one
UPDATE public_pages SET
  slug         = COALESCE(sqlc.narg('slug'), slug),
  title        = COALESCE(sqlc.narg('title'), title),
  content_md   = COALESCE(sqlc.narg('content_md'), content_md),
  is_published = COALESCE(sqlc.narg('is_published'), is_published),
  show_in_nav  = COALESCE(sqlc.narg('show_in_nav'), show_in_nav),
  sort_order   = COALESCE(sqlc.narg('sort_order'), sort_order),
  published_at = CASE WHEN COALESCE(sqlc.narg('is_published'), is_published) AND published_at IS NULL THEN now() ELSE published_at END
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeletePage :execrows
UPDATE public_pages SET deleted_at = now()
WHERE org_id = @org_id AND id = @id AND deleted_at IS NULL;

-- name: GetPublicOrgBySlug :one
SELECT o.*, s.logo_file_id, s.enabled_modules, s.masjid_cash_public
FROM organizations o
JOIN organization_settings s ON s.org_id = o.id
WHERE o.slug = @slug AND o.deleted_at IS NULL AND s.public_site_enabled;

-- name: ListPublishedPages :many
SELECT * FROM public_pages
WHERE org_id = @org_id AND deleted_at IS NULL AND is_published
ORDER BY sort_order, title, id;

-- name: GetPublishedPage :one
SELECT * FROM public_pages
WHERE org_id = @org_id AND slug = @slug AND deleted_at IS NULL AND is_published;

-- name: GetActivePeriod :one
SELECT id, name FROM periods WHERE org_id = @org_id AND is_active AND deleted_at IS NULL;

-- name: ListPublicPositions :many
SELECT id, parent_id, title, sort_order, category FROM positions
WHERE org_id = @org_id AND period_id = @period_id AND deleted_at IS NULL
ORDER BY sort_order, title, id;

-- name: ListPublicHolders :many
SELECT pa.position_id, pa.note, COALESCE(m.full_name, pa.holder_name, '')::text AS full_name
FROM position_assignments pa
LEFT JOIN members m ON m.id = pa.member_id AND m.org_id = pa.org_id AND m.deleted_at IS NULL
JOIN positions p ON p.id = pa.position_id AND p.org_id = pa.org_id
WHERE pa.org_id = @org_id AND p.period_id = @period_id AND pa.deleted_at IS NULL AND (pa.member_id IS NULL OR m.id IS NOT NULL)
  AND pa.start_date <= CURRENT_DATE AND (pa.end_date IS NULL OR pa.end_date >= CURRENT_DATE)
ORDER BY pa.sort_order, pa.start_date, full_name, pa.id;
