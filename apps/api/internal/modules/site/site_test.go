package site_test

import (
	"context"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

type pageResp struct {
	Data struct {
		ID          string  `json:"id"`
		Slug        string  `json:"slug"`
		IsPublished bool    `json:"is_published"`
		PublishedAt *string `json:"published_at"`
	} `json:"data"`
}

func TestPagesCRUDRBACAndPublicVisibility(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("super_admin")
	member, _ := env.LoginAs("anggota")
	anon := env.NewClient()

	body := map[string]any{"slug": "tentang-kami", "title": "Tentang Kami", "content_md": "# Halo\n\n<script>x</script>", "show_in_nav": true}
	testutil.AssertProblem(t, member.POST("/pages", body), 403, "FORBIDDEN")
	testutil.AssertProblem(t, anon.GET("/pages"), 401, "UNAUTHENTICATED")
	testutil.AssertProblem(t, member.GET("/pages"), 403, "FORBIDDEN")

	r := admin.POST("/pages", body)
	require.Equal(t, 201, r.Code, r.Body.String())
	var p pageResp
	r.JSON(t, &p)
	require.False(t, p.Data.IsPublished)
	require.Nil(t, p.Data.PublishedAt)
	require.Contains(t, r.Body.String(), `\u003cscript\u003ex`) // Markdown mentah disimpan apa adanya (escape JSON)

	// slug cadangan, duplikat, format, panjang
	for _, s := range []string{"jadwal", "kajian", "laporan-kas", "struktur", "verifikasi"} {
		testutil.AssertProblem(t, admin.POST("/pages", map[string]any{"slug": s, "title": "x", "content_md": ""}), 422, "VALIDATION_ERROR")
	}
	testutil.AssertProblem(t, admin.POST("/pages", map[string]any{"slug": "a", "title": "x", "content_md": ""}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.POST("/pages", body), 409, "CONFLICT")
	testutil.AssertProblem(t, admin.POST("/pages", map[string]any{"slug": "panjang", "title": "x", "content_md": strings.Repeat("a", 50001)}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.PATCH("/pages/"+p.Data.ID, map[string]any{"slug": "struktur"}), 422, "VALIDATION_ERROR")

	// draf tidak bocor
	testutil.AssertProblem(t, anon.GET("/public/al-hikmah/pages/tentang-kami"), 404, "NOT_FOUND")
	site := anon.GET("/public/al-hikmah/site")
	require.Equal(t, 200, site.Code)
	require.NotContains(t, site.Body.String(), "tentang-kami")

	// terbit
	r = admin.PATCH("/pages/"+p.Data.ID, map[string]any{"is_published": true})
	require.Equal(t, 200, r.Code, r.Body.String())
	var up pageResp
	r.JSON(t, &up)
	require.NotNil(t, up.Data.PublishedAt)
	first := *up.Data.PublishedAt
	g := anon.GET("/public/al-hikmah/pages/tentang-kami")
	require.Equal(t, 200, g.Code, g.Body.String())
	require.Equal(t, "public, max-age=60", g.Header().Get("Cache-Control"))
	require.Equal(t, "Accept-Encoding", g.Header().Get("Vary"))
	site = anon.GET("/public/al-hikmah/site")
	require.Contains(t, site.Body.String(), `"slug":"tentang-kami"`)

	// terbit ulang tidak mengubah published_at
	require.Equal(t, 200, admin.PATCH("/pages/"+p.Data.ID, map[string]any{"is_published": false}).Code)
	testutil.AssertProblem(t, anon.GET("/public/al-hikmah/pages/tentang-kami"), 404, "NOT_FOUND")
	r = admin.PATCH("/pages/"+p.Data.ID, map[string]any{"is_published": true})
	r.JSON(t, &up)
	require.Equal(t, first, *up.Data.PublishedAt)

	// list + get + audit
	l := admin.GET("/pages?q=tentang")
	require.Equal(t, 200, l.Code)
	require.Contains(t, l.Body.String(), `"total":1`)
	require.Equal(t, 200, admin.GET("/pages/"+p.Data.ID).Code)
	var n int
	require.NoError(t, env.Deps.Pool.QueryRow(context.Background(), `SELECT count(*) FROM audit_logs WHERE entity_type='public_page' AND entity_id=$1`, p.Data.ID).Scan(&n))
	require.Equal(t, 4, n) // create + 3 update

	// hapus
	require.Equal(t, 204, admin.DELETE("/pages/"+p.Data.ID).Code)
	testutil.AssertProblem(t, admin.GET("/pages/"+p.Data.ID), 404, "NOT_FOUND")
	testutil.AssertProblem(t, anon.GET("/public/al-hikmah/pages/tentang-kami"), 404, "NOT_FOUND")
}

func TestPublicSiteNavFollowsModulesAndCashFlag(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("super_admin")
	anon := env.NewClient()
	ctx := context.Background()

	nav := func() string {
		r := anon.GET("/public/al-hikmah/site")
		require.Equal(t, 200, r.Code, r.Body.String())
		return r.Body.String()
	}
	s := nav()
	require.Contains(t, s, `"Jadwal"`)
	require.Contains(t, s, `"Kajian"`)
	require.NotContains(t, s, `"Laporan Kas"`)

	_, err := env.Deps.Pool.Exec(ctx, `UPDATE organization_settings SET masjid_cash_public = true WHERE org_id = $1`, env.OrgID)
	require.NoError(t, err)
	require.Contains(t, nav(), `"Laporan Kas"`)

	require.Equal(t, 200, admin.PUT("/organization/modules/masjid", map[string]any{"enabled": false}).Code)
	s = nav()
	require.NotContains(t, s, `"Jadwal"`)
	require.NotContains(t, s, `"Laporan Kas"`)
	require.Contains(t, s, `"Struktur"`)
	require.Contains(t, s, `"Beranda"`)
	testutil.AssertProblem(t, admin.GET("/masjid/schedules"), 404, "MODULE_DISABLED")

	// nav menyertakan halaman show_in_nav terbit saja
	r := admin.POST("/pages", map[string]any{"slug": "menu-a", "title": "Menu A", "content_md": "x", "show_in_nav": true, "is_published": true})
	require.Equal(t, 201, r.Code, r.Body.String())
	require.Equal(t, 201, admin.POST("/pages", map[string]any{"slug": "tanpa-menu", "title": "Tanpa Menu", "content_md": "x", "is_published": true}).Code)
	s = nav()
	require.Contains(t, s, `"Menu A"`)
	require.Equal(t, 1, strings.Count(s, `"Tanpa Menu"`)) // hanya di pages, bukan nav
}

func TestPublicSiteUnknownDisabledAndIsolation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	anon := env.NewClient()
	admin, _ := env.LoginAs("super_admin")
	testutil.AssertProblem(t, anon.GET("/public/tidak-ada/site"), 404, "NOT_FOUND")
	testutil.AssertProblem(t, anon.GET("/public/tidak-ada/pages/x-y"), 404, "NOT_FOUND")
	testutil.AssertProblem(t, anon.GET("/public/tidak-ada/org-chart"), 404, "NOT_FOUND")

	require.Equal(t, 201, admin.POST("/pages", map[string]any{"slug": "rahasia-a", "title": "A", "content_md": "x", "is_published": true}).Code)

	orgB := env.CreateOrg("org-b")
	_ = orgB
	require.Equal(t, 200, anon.GET("/public/org-b/site").Code)
	testutil.AssertProblem(t, anon.GET("/public/org-b/pages/rahasia-a"), 404, "NOT_FOUND")
	require.NotContains(t, anon.GET("/public/org-b/site").Body.String(), "rahasia-a")

	_, err := env.Deps.Pool.Exec(context.Background(), `UPDATE organization_settings SET public_site_enabled = false WHERE org_id = $1`, env.OrgID)
	require.NoError(t, err)
	testutil.AssertProblem(t, anon.GET("/public/al-hikmah/site"), 404, "NOT_FOUND")
	testutil.AssertProblem(t, anon.GET("/public/al-hikmah/pages/rahasia-a"), 404, "NOT_FOUND")
	testutil.AssertProblem(t, anon.GET("/public/al-hikmah/org-chart"), 404, "NOT_FOUND")
}

func TestPublicOrgChartHasNoPersonalContact(t *testing.T) {
	env := testutil.NewTestEnv(t)
	anon := env.NewClient()
	ctx := context.Background()
	pool := env.Deps.Pool

	var period, ketua, wakil, member string
	require.NoError(t, pool.QueryRow(ctx, `INSERT INTO periods (org_id,name,start_date,end_date,is_active) VALUES ($1,'2026-2029','2026-01-01','2029-12-31',true) RETURNING id`, env.OrgID).Scan(&period))
	require.NoError(t, pool.QueryRow(ctx, `INSERT INTO positions (org_id,period_id,title,sort_order) VALUES ($1,$2,'Ketua',1) RETURNING id`, env.OrgID, period).Scan(&ketua))
	require.NoError(t, pool.QueryRow(ctx, `INSERT INTO positions (org_id,period_id,parent_id,title,sort_order,category) VALUES ($1,$2,$3,'Wakil',1,'seksi') RETURNING id`, env.OrgID, period, ketua).Scan(&wakil))
	require.NoError(t, pool.QueryRow(ctx, `INSERT INTO members (org_id,full_name,phone,email,address) VALUES ($1,'Budi Santoso','08123456789','budi@rahasia.test','Jl. Pribadi 1') RETURNING id`, env.OrgID).Scan(&member))
	_, err := pool.Exec(ctx, `INSERT INTO position_assignments (org_id,position_id,member_id,start_date) VALUES ($1,$2,$3,'2026-01-01')`, env.OrgID, ketua, member)
	require.NoError(t, err)

	_, err = pool.Exec(ctx, `INSERT INTO position_assignments (org_id,position_id,holder_name,note,sort_order,start_date) VALUES ($1,$2,'Kepala KUA Contoh','Camat',1,'2026-01-01')`, env.OrgID, ketua)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `UPDATE position_assignments SET sort_order=2, note='Ketua RW 04' WHERE member_id=$1`, member)
	require.NoError(t, err)
	// org lain: pemegang nama saja tidak boleh bocor
	orgB := env.CreateOrg("org-b")
	var periodB, posB string
	require.NoError(t, pool.QueryRow(ctx, `INSERT INTO periods (org_id,name,start_date,end_date,is_active) VALUES ($1,'B','2026-01-01','2029-12-31',true) RETURNING id`, orgB).Scan(&periodB))
	require.NoError(t, pool.QueryRow(ctx, `INSERT INTO positions (org_id,period_id,title) VALUES ($1,$2,'Ketua B') RETURNING id`, orgB, periodB).Scan(&posB))
	_, err = pool.Exec(ctx, `INSERT INTO position_assignments (org_id,position_id,holder_name,start_date) VALUES ($1,$2,'Luar Org B','2026-01-01')`, orgB, posB)
	require.NoError(t, err)

	r := anon.GET("/public/al-hikmah/org-chart")
	require.Equal(t, 200, r.Code, r.Body.String())
	raw := r.Body.String()
	require.Contains(t, raw, "Budi Santoso")
	require.Contains(t, raw, `"full_name":"Kepala KUA Contoh","note":"Camat"`)
	require.Contains(t, raw, `"note":"Ketua RW 04"`)
	require.Less(t, strings.Index(raw, "Kepala KUA Contoh"), strings.Index(raw, "Budi Santoso"))
	require.NotContains(t, raw, "Luar Org B")
	require.Contains(t, raw, "2026-2029")
	require.Contains(t, raw, "Wakil")
	require.Contains(t, raw, `"category":"harian"`)
	require.Contains(t, raw, `"category":"seksi"`)
	for _, bad := range []string{"phone", "email", "address", "08123456789", "rahasia.test", "Pribadi"} {
		require.NotContains(t, raw, bad)
	}
	require.Equal(t, "public, max-age=60", r.Header().Get("Cache-Control"))
}

// Halaman baru tanpa sort_order eksplisit ditaruh paling akhir (maks + 1), bukan paling atas (0).
func TestNewPageGetsNextSortOrder(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("super_admin")
	sort := func(slug string, extra map[string]any) int {
		body := map[string]any{"slug": slug, "title": slug, "content_md": ""}
		for k, v := range extra {
			body[k] = v
		}
		r := admin.POST("/pages", body)
		require.Equal(t, 201, r.Code, r.Body.String())
		var p struct {
			Data struct {
				SortOrder int `json:"sort_order"`
			} `json:"data"`
		}
		r.JSON(t, &p)
		return p.Data.SortOrder
	}
	require.Equal(t, 5, sort("halaman-lima", map[string]any{"sort_order": 5}))
	require.Equal(t, 6, sort("halaman-enam", nil))
	require.Equal(t, 7, sort("halaman-tujuh", nil))
	require.Equal(t, 0, sort("halaman-nol", map[string]any{"sort_order": 0}))
}

func TestPublicDefaultSite(t *testing.T) {
	env := testutil.NewTestEnv(t)
	anon := env.NewClient()

	r := anon.GET("/public/default-site")
	require.Equal(t, 200, r.Code, r.Body.String())
	require.JSONEq(t, `{"data":{"org_slug":"`+testutil.DefaultSlug+`"}}`, r.Body.String())
	require.Equal(t, "public, max-age=60", r.Header().Get("Cache-Control"))

	// situs publik dimatikan -> 404 (web jatuh ke /login)
	_, err := env.Pool.Exec(context.Background(),
		`UPDATE organization_settings SET public_site_enabled = false WHERE org_id = (SELECT id FROM organizations WHERE slug = $1)`, testutil.DefaultSlug)
	require.NoError(t, err)
	testutil.AssertProblem(t, anon.GET("/public/default-site"), 404, "NOT_FOUND")
}
