package structure_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

type idBody struct {
	Data struct {
		ID       string `json:"id"`
		IsActive bool   `json:"is_active"`
		Title    string `json:"title"`
		Holders  []struct {
			MemberID string `json:"member_id"`
		} `json:"holders"`
		Children *[]struct {
			ID string `json:"id"`
		} `json:"children"`
	} `json:"data"`
}

func mustID(t *testing.T, resp *testutil.Response, status int) string {
	t.Helper()
	require.Equal(t, status, resp.Code, resp.Body.String())
	var b idBody
	resp.JSON(t, &b)
	return b.Data.ID
}

func newPeriod(t *testing.T, c *testutil.Client, name string) string {
	return mustID(t, c.POST("/periods", map[string]any{"name": name, "start_date": "2024-01-01", "end_date": "2026-12-31"}), 201)
}

func newPosition(t *testing.T, c *testutil.Client, period, title string, parent *string) string {
	body := map[string]any{"period_id": period, "title": title}
	if parent != nil {
		body["parent_id"] = *parent
	}
	return mustID(t, c.POST("/positions", body), 201)
}

func newMember(t *testing.T, env *testutil.Env, name string) string {
	var id string
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`INSERT INTO members (org_id, full_name) VALUES ($1, $2) RETURNING id::text`, env.OrgID, name).Scan(&id))
	return id
}

func auditCount(t *testing.T, env *testutil.Env, entity string) int {
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`SELECT count(*) FROM audit_logs WHERE org_id=$1 AND entity_type=$2`, env.OrgID, entity).Scan(&n))
	return n
}

func TestStructureRBAC(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	period := newPeriod(t, admin, "P1")
	pos := newPosition(t, admin, period, "Ketua", nil)
	member := newMember(t, env, "Budi")
	asg := mustID(t, admin.POST("/positions/"+pos+"/assignments", map[string]any{"member_id": member, "start_date": "2024-02-01"}), 201)

	type call struct {
		name   string
		write  bool
		method string
		path   string
		body   any
	}
	other := "00000000-0000-0000-0000-000000000001"
	calls := []call{
		{"listPeriods", false, "GET", "/periods", nil},
		{"getPeriod", false, "GET", "/periods/" + period, nil},
		{"listPositions", false, "GET", "/positions?period_id=" + period, nil},
		{"getPosition", false, "GET", "/positions/" + pos, nil},
		{"getOrgChart", false, "GET", "/org-chart?period_id=" + period, nil},
		{"createPeriod", true, "POST", "/periods", map[string]any{"name": "X", "start_date": "2030-01-01", "end_date": "2031-01-01"}},
		{"updatePeriod", true, "PATCH", "/periods/" + period, map[string]any{"name": "Y"}},
		{"activatePeriod", true, "POST", "/periods/" + period + "/activate", nil},
		{"deletePeriod", true, "DELETE", "/periods/" + other, nil},
		{"createPosition", true, "POST", "/positions", map[string]any{"period_id": period, "title": "Z"}},
		{"updatePosition", true, "PATCH", "/positions/" + pos, map[string]any{"title": "K"}},
		{"deletePosition", true, "DELETE", "/positions/" + other, nil},
		{"createAssignment", true, "POST", "/positions/" + pos + "/assignments", map[string]any{"member_id": member, "start_date": "2024-02-01"}},
		{"updateAssignment", true, "PATCH", "/assignments/" + asg, map[string]any{"end_date": "2024-12-31"}},
		{"deleteAssignment", true, "DELETE", "/assignments/" + other, nil},
	}
	for _, role := range []string{"super_admin", "ketua", "sekretaris", "bendahara", "anggota"} {
		c, _ := env.LoginAs(role)
		canWrite := role == "super_admin" || role == "ketua" || role == "sekretaris"
		for _, k := range calls {
			resp := c.Do(k.method, k.path, k.body)
			label := fmt.Sprintf("%s %s", role, k.name)
			if k.write && !canWrite {
				testutil.AssertProblem(t, resp, http.StatusForbidden, "FORBIDDEN")
				continue
			}
			require.NotEqual(t, http.StatusForbidden, resp.Code, label)
			require.NotEqual(t, http.StatusUnauthorized, resp.Code, label)
			require.Less(t, resp.Code, 500, label+" "+resp.Body.String())
		}
	}
}

func TestPeriods(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("sekretaris")

	testutil.AssertProblem(t, c.POST("/periods", map[string]any{"name": "Salah", "start_date": "2025-01-01", "end_date": "2024-01-01"}), 422, "VALIDATION_ERROR")
	p1 := newPeriod(t, c, "2024-2026")
	p2 := newPeriod(t, c, "2027-2029")

	// aktivasi menonaktifkan yang lain
	require.Equal(t, 200, c.POST("/periods/"+p1+"/activate", nil).Code)
	require.Equal(t, 200, c.POST("/periods/"+p2+"/activate", nil).Code)
	var one, two idBody
	c.GET("/periods/"+p1).JSON(t, &one)
	c.GET("/periods/"+p2).JSON(t, &two)
	require.False(t, one.Data.IsActive)
	require.True(t, two.Data.IsActive)

	// ubah: tanggal akhir sebelum mulai ditolak
	testutil.AssertProblem(t, c.PATCH("/periods/"+p1, map[string]any{"end_date": "2000-01-01"}), 422, "VALIDATION_ERROR")
	require.Equal(t, 200, c.PATCH("/periods/"+p1, map[string]any{"name": "Baru"}).Code)

	// daftar + sort allowlist
	require.Equal(t, 200, c.GET("/periods?q=baru&sort=-name").Code)
	testutil.AssertProblem(t, c.GET("/periods?sort=password"), 422, "VALIDATION_ERROR")

	// hapus: periode berjabatan -> 409; kosong -> 204
	newPosition(t, c, p1, "Ketua", nil)
	testutil.AssertProblem(t, c.DELETE("/periods/"+p1), 409, "CONFLICT")
	require.Equal(t, 204, c.DELETE("/periods/"+p2).Code)
	testutil.AssertProblem(t, c.GET("/periods/"+p2), 404, "NOT_FOUND")

	require.GreaterOrEqual(t, auditCount(t, env, "period"), 6)
}

func TestPositionTreeRules(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("sekretaris")
	p1 := newPeriod(t, c, "P1")
	p2 := newPeriod(t, c, "P2")

	// rantai kedalaman 5 diperbolehkan, tingkat ke-6 ditolak
	ids := []string{newPosition(t, c, p1, "L1", nil)}
	for i := 2; i <= 5; i++ {
		ids = append(ids, newPosition(t, c, p1, fmt.Sprintf("L%d", i), &ids[i-2]))
	}
	testutil.AssertProblem(t, c.POST("/positions", map[string]any{"period_id": p1, "title": "L6", "parent_id": ids[4]}), 422, "VALIDATION_ERROR")

	// siklus: akar menjadi anak turunannya / dirinya sendiri
	testutil.AssertProblem(t, c.PATCH("/positions/"+ids[0], map[string]any{"parent_id": ids[3]}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.PATCH("/positions/"+ids[1], map[string]any{"parent_id": ids[1]}), 422, "VALIDATION_ERROR")

	// memindahkan subpohon sehingga kedalaman > 5 ditolak
	side := newPosition(t, c, p1, "S1", nil)
	sideChild := newPosition(t, c, p1, "S2", &side)
	testutil.AssertProblem(t, c.PATCH("/positions/"+side, map[string]any{"parent_id": ids[3]}), 422, "VALIDATION_ERROR")
	// pindah daun ke kedalaman 5 boleh; pindah ke akar dengan null boleh
	require.Equal(t, 200, c.PATCH("/positions/"+sideChild, map[string]any{"parent_id": ids[3]}).Code)
	require.Equal(t, 200, c.PATCH("/positions/"+sideChild, map[string]any{"parent_id": nil}).Code)

	// induk harus satu periode; periode/induk tak dikenal ditolak
	other := newPosition(t, c, p2, "Lain", nil)
	testutil.AssertProblem(t, c.POST("/positions", map[string]any{"period_id": p1, "title": "X", "parent_id": other}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.PATCH("/positions/"+side, map[string]any{"parent_id": other}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.POST("/positions", map[string]any{"period_id": "00000000-0000-0000-0000-000000000009", "title": "X"}), 422, "VALIDATION_ERROR")

	// daftar: pohon vs datar
	var tree struct {
		Data []struct {
			ID       string `json:"id"`
			Children []struct {
				ID       string `json:"id"`
				Children []struct {
					ID string `json:"id"`
				} `json:"children"`
			} `json:"children"`
		} `json:"data"`
		Meta struct{ Total int } `json:"meta"`
	}
	r := c.GET("/positions?period_id=" + p1 + "&tree=true")
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &tree)
	require.Len(t, tree.Data, 3) // L1, S1, S2(akar)
	require.Equal(t, 7, tree.Meta.Total)
	require.Equal(t, ids[0], tree.Data[0].ID)
	require.Len(t, tree.Data[0].Children, 1)
	require.Len(t, tree.Data[0].Children[0].Children, 1)

	var flat struct {
		Data []struct {
			ID       string `json:"id"`
			Children *int   `json:"children"`
		} `json:"data"`
	}
	r = c.GET("/positions?period_id=" + p1 + "&tree=false")
	r.JSON(t, &flat)
	require.Len(t, flat.Data, 7)
	require.Nil(t, flat.Data[0].Children)
	testutil.AssertProblem(t, c.GET("/positions?period_id=00000000-0000-0000-0000-000000000009"), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.GET("/positions?sort=x"), 422, "VALIDATION_ERROR")

	// hapus: punya anak -> 409; daun -> 204
	testutil.AssertProblem(t, c.DELETE("/positions/"+ids[0]), 409, "CONFLICT")
	require.Equal(t, 204, c.DELETE("/positions/"+ids[4]).Code)
	require.GreaterOrEqual(t, auditCount(t, env, "position"), 9)
}

func TestAssignmentsAndOrgChart(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("sekretaris")
	period := newPeriod(t, c, "P1")
	ketua := newPosition(t, c, period, "Ketua", nil)
	wakil := newPosition(t, c, period, "Wakil", &ketua)
	budi := newMember(t, env, "Budi")
	siti := newMember(t, env, "Siti")

	// satu anggota boleh banyak jabatan; duplikat aktif -> 409
	a1 := mustID(t, c.POST("/positions/"+ketua+"/assignments", map[string]any{"member_id": budi, "start_date": "2024-02-01"}), 201)
	mustID(t, c.POST("/positions/"+wakil+"/assignments", map[string]any{"member_id": budi, "start_date": "2024-02-01"}), 201)
	testutil.AssertProblem(t, c.POST("/positions/"+ketua+"/assignments", map[string]any{"member_id": budi, "start_date": "2024-03-01"}), 409, "CONFLICT")
	testutil.AssertProblem(t, c.POST("/positions/"+ketua+"/assignments", map[string]any{"member_id": siti, "start_date": "2024-03-01", "end_date": "2023-01-01"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.POST("/positions/"+ketua+"/assignments", map[string]any{"member_id": "00000000-0000-0000-0000-000000000009", "start_date": "2024-03-01"}), 422, "VALIDATION_ERROR")

	// bagan: default periode aktif (belum ada -> 404), lalu aktif
	testutil.AssertProblem(t, c.GET("/org-chart"), 404, "NOT_FOUND")
	require.Equal(t, 200, c.POST("/periods/"+period+"/activate", nil).Code)
	var chart struct {
		Data struct {
			Period    struct{ ID string }
			Positions []struct {
				ID      string `json:"id"`
				Holders []struct {
					MemberID string `json:"member_id"`
					FullName string `json:"full_name"`
				} `json:"holders"`
				Children []struct {
					Holders []struct{ MemberID string } `json:"holders"`
				} `json:"children"`
			} `json:"positions"`
		} `json:"data"`
	}
	r := c.GET("/org-chart")
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &chart)
	require.Equal(t, period, chart.Data.Period.ID)
	require.Len(t, chart.Data.Positions, 1)
	require.Equal(t, "Budi", chart.Data.Positions[0].Holders[0].FullName)
	require.Len(t, chart.Data.Positions[0].Children[0].Holders, 1)

	// hapus jabatan dengan pemegang aktif -> 409; hapus anggota yang menjabat dilindungi modul members
	testutil.AssertProblem(t, c.DELETE("/positions/"+wakil), 409, "CONFLICT")

	// akhiri penugasan: pemegang hilang dari bagan, jabatan dapat dihapus
	require.Equal(t, 200, c.PATCH("/assignments/"+a1, map[string]any{"end_date": "2024-06-30"}).Code)
	testutil.AssertProblem(t, c.PATCH("/assignments/"+a1, map[string]any{"end_date": "2020-01-01"}), 422, "VALIDATION_ERROR")
	r = c.GET("/org-chart")
	r.JSON(t, &chart)
	require.Empty(t, chart.Data.Positions[0].Holders)
	// buka kembali (null) lalu hapus penugasan
	require.Equal(t, 200, c.PATCH("/assignments/"+a1, map[string]any{"end_date": nil}).Code)
	require.Equal(t, 204, c.DELETE("/assignments/"+a1).Code)
	testutil.AssertProblem(t, c.DELETE("/assignments/"+a1), 404, "NOT_FOUND")
	require.GreaterOrEqual(t, auditCount(t, env, "position_assignment"), 5)
}

func TestStructureIsolatedByOrg(t *testing.T) {
	env := testutil.NewTestEnv(t)
	orgB := env.CreateOrg("org-b")
	ctx := context.Background()
	var periodB, posB, memberB, asgB string
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO periods (org_id,name,start_date,end_date) VALUES ($1,'B','2020-01-01','2021-01-01') RETURNING id::text`, orgB).Scan(&periodB))
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO positions (org_id,period_id,title) VALUES ($1,$2,'Ketua B') RETURNING id::text`, orgB, periodB).Scan(&posB))
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO members (org_id,full_name) VALUES ($1,'Anggota B') RETURNING id::text`, orgB).Scan(&memberB))
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO position_assignments (org_id,position_id,member_id,start_date) VALUES ($1,$2,$3,'2020-01-01') RETURNING id::text`, orgB, posB, memberB).Scan(&asgB))

	c, _ := env.LoginAs("super_admin")
	for _, p := range []string{"/periods/" + periodB, "/positions/" + posB, "/org-chart?period_id=" + periodB, "/positions?period_id=" + periodB} {
		testutil.AssertProblem(t, c.GET(p), 404, "NOT_FOUND")
	}
	testutil.AssertProblem(t, c.PATCH("/periods/"+periodB, map[string]any{"name": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.POST("/periods/"+periodB+"/activate", nil), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.DELETE("/periods/"+periodB), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.PATCH("/positions/"+posB, map[string]any{"title": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.DELETE("/positions/"+posB), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.PATCH("/assignments/"+asgB, map[string]any{"end_date": "2021-01-01"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.DELETE("/assignments/"+asgB), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.POST("/positions/"+posB+"/assignments", map[string]any{"member_id": memberB, "start_date": "2024-01-01"}), 404, "NOT_FOUND")

	// anggota org lain tidak bisa ditugaskan, induk/periode org lain ditolak
	// pemegang nama saja milik org lain tidak terlihat dan tidak bisa diubah
	var asgName string
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO position_assignments (org_id,position_id,holder_name,start_date) VALUES ($1,$2,'Luar Org B','2020-01-01') RETURNING id::text`, orgB, posB).Scan(&asgName))
	testutil.AssertProblem(t, c.PATCH("/assignments/"+asgName, map[string]any{"holder_name": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.DELETE("/assignments/"+asgName), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.POST("/positions/"+posB+"/assignments", map[string]any{"holder_name": "x", "start_date": "2024-01-01"}), 404, "NOT_FOUND")
	activeA := newPeriod(t, c, "Aktif A")
	newPosition(t, c, activeA, "Ketua", nil)
	require.Equal(t, 200, c.POST("/periods/"+activeA+"/activate", nil).Code)
	require.NotContains(t, c.GET("/org-chart").Body.String(), "Luar Org B")

	own := newPeriod(t, c, "Milik A")
	ownPos := newPosition(t, c, own, "Ketua", nil)
	testutil.AssertProblem(t, c.POST("/positions/"+ownPos+"/assignments", map[string]any{"member_id": memberB, "start_date": "2024-01-01"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.POST("/positions", map[string]any{"period_id": periodB, "title": "X"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.POST("/positions", map[string]any{"period_id": own, "title": "X", "parent_id": posB}), 422, "VALIDATION_ERROR")
}

func TestPositionCategory(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("sekretaris")
	period := newPeriod(t, c, "P1")
	require.Equal(t, 200, c.POST("/periods/"+period+"/activate", nil).Code)

	type catBody struct {
		Data struct {
			ID       string `json:"id"`
			Title    string `json:"title"`
			Category string `json:"category"`
		} `json:"data"`
	}
	create := func(body map[string]any) catBody {
		body["period_id"] = period
		r := c.POST("/positions", body)
		require.Equal(t, 201, r.Code, r.Body.String())
		var b catBody
		r.JSON(t, &b)
		return b
	}
	require.Equal(t, "harian", create(map[string]any{"title": "Ketua", "sort_order": 1}).Data.Category)
	require.Equal(t, "dewan", create(map[string]any{"title": "Pembina", "category": "dewan", "sort_order": 2}).Data.Category)
	seksi := create(map[string]any{"title": "Seksi", "category": "seksi", "sort_order": 3})
	require.Equal(t, "seksi", seksi.Data.Category)

	testutil.AssertProblem(t, c.POST("/positions", map[string]any{"period_id": period, "title": "X", "category": "lain"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.PATCH("/positions/"+seksi.Data.ID, map[string]any{"category": "lain"}), 422, "VALIDATION_ERROR")

	// PATCH tanpa category tidak mengembalikannya ke harian
	r := c.PATCH("/positions/"+seksi.Data.ID, map[string]any{"title": "X"})
	require.Equal(t, 200, r.Code, r.Body.String())
	var got catBody
	r.JSON(t, &got)
	require.Equal(t, "X", got.Data.Title)
	require.Equal(t, "seksi", got.Data.Category)

	// PATCH category tersimpan dan tercatat di audit
	r = c.PATCH("/positions/"+seksi.Data.ID, map[string]any{"category": "dewan"})
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &got)
	require.Equal(t, "dewan", got.Data.Category)
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`SELECT count(*) FROM audit_logs WHERE org_id=$1 AND entity_type='position' AND entity_id=$2 AND changes::text LIKE '%category%dewan%'`,
		env.OrgID, seksi.Data.ID).Scan(&n))
	require.Equal(t, 1, n)

	var chart struct {
		Data struct {
			Positions []struct {
				Category string `json:"category"`
			} `json:"positions"`
		} `json:"data"`
	}
	r = c.GET("/org-chart")
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &chart)
	require.Len(t, chart.Data.Positions, 3)
	require.Equal(t, []string{"harian", "dewan", "dewan"}, []string{chart.Data.Positions[0].Category, chart.Data.Positions[1].Category, chart.Data.Positions[2].Category})
}

type holderRow struct {
	AssignmentID string  `json:"assignment_id"`
	MemberID     *string `json:"member_id"`
	FullName     string  `json:"full_name"`
	PhotoURL     *string `json:"photo_url"`
	Note         string  `json:"note"`
	SortOrder    int     `json:"sort_order"`
}

type asgBody struct {
	Data struct {
		ID         string  `json:"id"`
		MemberID   *string `json:"member_id"`
		HolderName *string `json:"holder_name"`
		Note       string  `json:"note"`
		SortOrder  int     `json:"sort_order"`
	} `json:"data"`
}

func assignment(t *testing.T, r *testutil.Response, status int) asgBody {
	t.Helper()
	require.Equal(t, status, r.Code, r.Body.String())
	var b asgBody
	r.JSON(t, &b)
	return b
}

func holdersOf(t *testing.T, c *testutil.Client, position string) []holderRow {
	t.Helper()
	r := c.GET("/positions/" + position)
	require.Equal(t, 200, r.Code, r.Body.String())
	var b struct {
		Data struct {
			Holders []holderRow `json:"holders"`
		} `json:"data"`
	}
	r.JSON(t, &b)
	return b.Data.Holders
}

func holderNames(rows []holderRow) []string {
	out := make([]string, len(rows))
	for i, h := range rows {
		out[i] = h.FullName
	}
	return out
}

// requireFieldError memastikan 422 menunjuk field tertentu.
func requireFieldError(t *testing.T, r *testutil.Response, field string) {
	t.Helper()
	testutil.AssertProblem(t, r, 422, "VALIDATION_ERROR")
	require.Contains(t, r.Body.String(), `"field":"`+field+`"`)
}

func TestNameOnlyHolder(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("sekretaris")
	period := newPeriod(t, c, "P1")
	pos := newPosition(t, c, period, "Pelindung", nil)
	path := "/positions/" + pos + "/assignments"
	budi := newMember(t, env, "Budi")
	members := func() (n int) {
		require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM members WHERE org_id=$1`, env.OrgID).Scan(&n))
		return n
	}
	before, audits := members(), auditCount(t, env, "position_assignment")

	a := assignment(t, c.POST(path, map[string]any{"holder_name": "  Kepala KUA Contoh ", "start_date": "2024-02-01", "note": " Camat "}), 201)
	require.Nil(t, a.Data.MemberID)
	require.NotNil(t, a.Data.HolderName)
	require.Equal(t, "Kepala KUA Contoh", *a.Data.HolderName)
	require.Equal(t, "Camat", a.Data.Note)
	require.Equal(t, 1, a.Data.SortOrder)
	hs := holdersOf(t, c, pos)
	require.Len(t, hs, 1)
	require.Nil(t, hs[0].MemberID)
	require.Nil(t, hs[0].PhotoURL)
	require.Equal(t, "Kepala KUA Contoh", hs[0].FullName)
	require.Equal(t, "Camat", hs[0].Note)
	require.Equal(t, before, members())
	require.Equal(t, audits+1, auditCount(t, env, "position_assignment"))

	// tepat satu dari member_id / holder_name, dan batas panjang/rentang
	long := strings.Repeat("a", 201)
	requireFieldError(t, c.POST(path, map[string]any{"member_id": budi, "holder_name": "X", "start_date": "2024-02-01"}), "holder_name")
	requireFieldError(t, c.POST(path, map[string]any{"start_date": "2024-02-01"}), "member_id")
	requireFieldError(t, c.POST(path, map[string]any{"holder_name": "   ", "start_date": "2024-02-01"}), "holder_name")
	testutil.AssertProblem(t, c.POST(path, map[string]any{"holder_name": "", "start_date": "2024-02-01"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.POST(path, map[string]any{"holder_name": long, "start_date": "2024-02-01"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.POST(path, map[string]any{"holder_name": "Y", "note": long, "start_date": "2024-02-01"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.POST(path, map[string]any{"holder_name": "Y", "sort_order": -1, "start_date": "2024-02-01"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.POST(path, map[string]any{"holder_name": "Y", "sort_order": 100001, "start_date": "2024-02-01"}), 422, "VALIDATION_ERROR")
	require.Len(t, holdersOf(t, c, pos), 1)

	// nama sama (beda kapital) masih aktif -> 409; setelah diakhiri -> 201
	dup := map[string]any{"holder_name": "kepala kua contoh", "start_date": "2024-03-01"}
	r := c.POST(path, dup)
	testutil.AssertProblem(t, r, 409, "CONFLICT")
	require.Contains(t, r.Body.String(), "Nama sudah menjabat pada jabatan ini")
	require.Equal(t, 200, c.PATCH("/assignments/"+a.Data.ID, map[string]any{"end_date": "2024-02-28"}).Code)
	second := assignment(t, c.POST(path, dup), 201)
	testutil.AssertProblem(t, c.PATCH("/assignments/"+a.Data.ID, map[string]any{"end_date": nil}), 409, "CONFLICT")

	// ubah nama: aturan sama dengan buat; ganti nama ke yang masih aktif -> 409
	third := assignment(t, c.POST(path, map[string]any{"holder_name": "Ketua RW Contoh", "start_date": "2024-03-01"}), 201)
	testutil.AssertProblem(t, c.PATCH("/assignments/"+third.Data.ID, map[string]any{"holder_name": "KEPALA KUA CONTOH"}), 409, "CONFLICT")
	requireFieldError(t, c.PATCH("/assignments/"+third.Data.ID, map[string]any{"holder_name": "  "}), "holder_name")
	testutil.AssertProblem(t, c.PATCH("/assignments/"+third.Data.ID, map[string]any{"holder_name": long}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.PATCH("/assignments/"+third.Data.ID, map[string]any{"note": long}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.PATCH("/assignments/"+third.Data.ID, map[string]any{"sort_order": 100001}), 422, "VALIDATION_ERROR")
	got := assignment(t, c.PATCH("/assignments/"+third.Data.ID, map[string]any{"holder_name": " Lurah Contoh "}), 200)
	require.Equal(t, "Lurah Contoh", *got.Data.HolderName)
	require.Equal(t, third.Data.SortOrder, got.Data.SortOrder)
	// huruf kapital nama sendiri boleh diperbaiki
	assignment(t, c.PATCH("/assignments/"+second.Data.ID, map[string]any{"holder_name": "Kepala KUA Contoh"}), 200)

	// penetapan anggota: tanpa nama bebas; note + sort_order tersimpan
	m := assignment(t, c.POST(path, map[string]any{"member_id": budi, "start_date": "2024-02-01"}), 201)
	require.Nil(t, m.Data.HolderName)
	require.Equal(t, budi, *m.Data.MemberID)
	requireFieldError(t, c.PATCH("/assignments/"+m.Data.ID, map[string]any{"holder_name": "X"}), "holder_name")
	got = assignment(t, c.PATCH("/assignments/"+m.Data.ID, map[string]any{"note": " Ketua RW 04 ", "sort_order": 7}), 200)
	require.Equal(t, "Ketua RW 04", got.Data.Note)
	require.Equal(t, 7, got.Data.SortOrder)
	// PATCH field lain tidak menghapus note; note kosong menghapusnya
	got = assignment(t, c.PATCH("/assignments/"+m.Data.ID, map[string]any{"start_date": "2024-02-02"}), 200)
	require.Equal(t, "Ketua RW 04", got.Data.Note)
	require.Equal(t, 7, got.Data.SortOrder)
	got = assignment(t, c.PATCH("/assignments/"+m.Data.ID, map[string]any{"note": ""}), 200)
	require.Equal(t, "", got.Data.Note)

	// pemegang nama saja ikut melindungi jabatan dari penghapusan dan bisa dicabut
	testutil.AssertProblem(t, c.DELETE("/positions/"+pos), 409, "CONFLICT")
	require.Equal(t, 204, c.DELETE("/assignments/"+third.Data.ID).Code)
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`SELECT count(*) FROM audit_logs WHERE org_id=$1 AND entity_id=$2 AND changes::text LIKE '%holder_name%Lurah Contoh%'`,
		env.OrgID, third.Data.ID).Scan(&n))
	require.Positive(t, n)
}

func TestHolderOrder(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("sekretaris")
	period := newPeriod(t, c, "P1")
	pos := newPosition(t, c, period, "Penasehat", nil)
	path := "/positions/" + pos + "/assignments"
	var ids []string
	// tanpa sort_order: urutan pembuatan, bukan tanggal mulai atau nama
	for i, b := range []map[string]any{
		{"holder_name": "Citra", "start_date": "2024-03-01"},
		{"member_id": newMember(t, env, "Budi"), "start_date": "2024-02-01"},
		{"holder_name": "Ahmad", "start_date": "2024-01-01"},
	} {
		a := assignment(t, c.POST(path, b), 201)
		require.Equal(t, i+1, a.Data.SortOrder)
		ids = append(ids, a.Data.ID)
	}
	require.Equal(t, []string{"Citra", "Budi", "Ahmad"}, holderNames(holdersOf(t, c, pos)))

	for i, id := range ids {
		assignment(t, c.PATCH("/assignments/"+id, map[string]any{"sort_order": 3 - i}), 200)
	}
	require.Equal(t, []string{"Ahmad", "Budi", "Citra"}, holderNames(holdersOf(t, c, pos)))

	// sort_order sama: tanggal mulai, lalu nama
	for _, id := range ids {
		assignment(t, c.PATCH("/assignments/"+id, map[string]any{"sort_order": 0}), 200)
	}
	require.Equal(t, []string{"Ahmad", "Budi", "Citra"}, holderNames(holdersOf(t, c, pos)))
	assignment(t, c.PATCH("/assignments/"+ids[2], map[string]any{"start_date": "2024-03-01"}), 200)
	require.Equal(t, []string{"Budi", "Ahmad", "Citra"}, holderNames(holdersOf(t, c, pos)))

	// eksplisit 0 dihormati; berikutnya tetap maks+1; tidak melewati batas
	require.Equal(t, 0, assignment(t, c.POST(path, map[string]any{"holder_name": "Dewi", "sort_order": 0, "start_date": "2024-04-01"}), 201).Data.SortOrder)
	require.Equal(t, 100000, assignment(t, c.POST(path, map[string]any{"holder_name": "Eka", "sort_order": 100000, "start_date": "2024-04-01"}), 201).Data.SortOrder)
	require.Equal(t, 100000, assignment(t, c.POST(path, map[string]any{"holder_name": "Fajar", "start_date": "2024-04-01"}), 201).Data.SortOrder)
}
