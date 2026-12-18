package dashboard_test

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

type resp struct {
	Data map[string]json.RawMessage `json:"data"`
}

func get(t *testing.T, c *testutil.Client) map[string]json.RawMessage {
	t.Helper()
	r := c.GET("/dashboard")
	require.Equal(t, 200, r.Code, r.Body.String())
	var out resp
	r.JSON(t, &out)
	return out.Data
}

func exec(t *testing.T, env *testutil.Env, sql string, args ...any) {
	t.Helper()
	_, err := env.Pool.Exec(context.Background(), sql, args...)
	require.NoError(t, err)
}

func setMasjid(t *testing.T, env *testutil.Env, on bool) {
	mods := []string{}
	if on {
		mods = []string{"masjid"}
	}
	exec(t, env, `UPDATE organization_settings SET enabled_modules = $1 WHERE org_id = $2`, mods, env.OrgID)
	env.Deps.Modules.Invalidate(env.OrgID)
}

// Kriteria 1: blok tidak berhak = field tidak ada (bukan 0); tabel-driven 5 role x modul masjid ON/OFF.
func TestDashboardPerRole(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec, _ := env.LoginAs("sekretaris")
	bend, _ := env.LoginAs("bendahara")
	require.Equal(t, 201, sec.POST("/letters-in", map[string]any{"category": "undangan", "letter_date": "2026-12-01", "received_date": "2026-12-02",
		"sender": "Kemenag", "subject": "Undangan"}).Code)
	require.Equal(t, 201, bend.POST("/masjid/cash/transactions", map[string]any{"type": "in", "category": "donasi", "amount": 500000, "occurred_on": "2026-12-01"}).Code)
	require.Equal(t, 201, bend.POST("/masjid/cash/transactions", map[string]any{"type": "out", "category": "listrik_air", "amount": 120000, "occurred_on": "2026-12-02"}).Code)
	soon := time.Now().Add(48 * time.Hour).UTC().Format(time.RFC3339)
	far := time.Now().Add(20 * 24 * time.Hour).UTC().Format(time.RFC3339)
	require.Equal(t, 201, sec.POST("/masjid/kajian", map[string]any{"title": "Kajian Fiqih", "speaker_name": "Ust. Ahmad", "starts_at": soon}).Code)
	require.Equal(t, 201, sec.POST("/masjid/schedules", map[string]any{"kind": "imam", "prayer": "subuh", "assignee_name": "Pak Budi",
		"starts_at": soon, "ends_at": time.Now().Add(49 * time.Hour).UTC().Format(time.RFC3339)}).Code)
	require.Equal(t, 201, sec.POST("/masjid/schedules", map[string]any{"kind": "imam", "prayer": "subuh", "assignee_name": "Pak Jauh",
		"starts_at": far, "ends_at": time.Now().Add(21 * 24 * time.Hour).UTC().Format(time.RFC3339)}).Code)

	always := []string{"my_pending_dispositions"}
	cases := []struct {
		role        string
		base, masjd []string
	}{
		{"super_admin", []string{"letters_in_new", "letters_out_pending_review", "my_pending_signatures", "recent_activity"}, []string{"upcoming_schedules", "upcoming_kajian", "cash_balance"}},
		{"ketua", []string{"letters_in_new", "letters_out_pending_review", "my_pending_signatures", "recent_activity"}, []string{"upcoming_schedules", "upcoming_kajian", "cash_balance"}},
		{"sekretaris", []string{"letters_in_new", "letters_out_pending_review", "my_pending_signatures"}, []string{"upcoming_schedules", "upcoming_kajian"}},
		{"bendahara", []string{"letters_in_new", "my_pending_signatures"}, []string{"upcoming_schedules", "upcoming_kajian", "cash_balance"}},
		{"anggota", nil, []string{"upcoming_schedules", "upcoming_kajian"}},
	}
	all := []string{"letters_in_new", "letters_out_pending_review", "my_pending_signatures", "my_pending_dispositions",
		"upcoming_schedules", "upcoming_kajian", "cash_balance", "recent_activity"}
	for _, on := range []bool{true, false} {
		setMasjid(t, env, on)
		for _, tc := range cases {
			c, _ := env.LoginAs(tc.role)
			d := get(t, c)
			want := map[string]bool{}
			for _, k := range append(append([]string{}, always...), tc.base...) {
				want[k] = true
			}
			if on {
				for _, k := range tc.masjd {
					want[k] = true
				}
			}
			for _, k := range all {
				_, has := d[k]
				require.Equal(t, want[k], has, "role=%s masjid=%v field=%s", tc.role, on, k)
			}
		}
	}

	setMasjid(t, env, true)
	admin, _ := env.LoginAs("super_admin")
	d := get(t, admin)
	var n int
	require.NoError(t, json.Unmarshal(d["letters_in_new"], &n))
	require.Equal(t, 1, n)
	var bal int64
	require.NoError(t, json.Unmarshal(d["cash_balance"], &bal))
	require.Equal(t, int64(380000), bal)
	var sch []struct {
		AssigneeName string `json:"assignee_name"`
	}
	require.NoError(t, json.Unmarshal(d["upcoming_schedules"], &sch))
	require.Len(t, sch, 1) // jadwal 20 hari lagi di luar jendela 7 hari
	require.Equal(t, "Pak Budi", sch[0].AssigneeName)
	var kj []struct{ Title string }
	require.NoError(t, json.Unmarshal(d["upcoming_kajian"], &kj))
	require.Len(t, kj, 1)
	var act []struct{ Summary string }
	require.NoError(t, json.Unmarshal(d["recent_activity"], &act))
	require.NotEmpty(t, act)
	require.LessOrEqual(t, len(act), 10)
}

// Tanpa sesi -> 401; isolasi org: data org lain tidak ikut terhitung.
func TestDashboardAuthAndOrgIsolation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	require.Equal(t, 401, env.NewClient().GET("/dashboard").Code)

	orgB := env.CreateOrg("org-b", "masjid")
	exec(t, env, `INSERT INTO letters_in (org_id, agenda_no, category, letter_date, received_date, sender, subject) VALUES ($1,1,'lainnya','2026-12-01','2026-12-01','X','Surat org B')`, orgB)
	exec(t, env, `INSERT INTO masjid_cash_transactions (org_id, occurred_on, type, category, amount) VALUES ($1,'2026-12-01','in','donasi',999999)`, orgB)
	admin, _ := env.LoginAs("super_admin")
	d := get(t, admin)
	require.JSONEq(t, "0", string(d["letters_in_new"]))
	require.JSONEq(t, "0", string(d["cash_balance"]))
	require.JSONEq(t, "[]", string(d["upcoming_kajian"]))
}

// my_pending_signatures hanya menghitung dokumen signing yang sudah giliran user; my_pending_dispositions menghitung yang belum selesai.
func TestDashboardMyPendingCounts(t *testing.T) {
	env := testutil.NewTestEnv(t)
	ketua, ku := env.LoginAs("ketua")
	bend, bu := env.LoginAs("bendahara")
	sec, su := env.LoginAs("sekretaris")

	var fileID string
	require.NoError(t, env.Pool.QueryRow(context.Background(), `INSERT INTO files (org_id, storage_key, original_name, mime_type, size_bytes, sha256, purpose)
		VALUES ($1,'k/x','x.pdf','application/pdf',1,'abc','document') RETURNING id::text`, env.OrgID).Scan(&fileID))
	doc := func(status string) string {
		var id string
		require.NoError(t, env.Pool.QueryRow(context.Background(), `INSERT INTO documents (org_id, title, file_id, file_sha256, status) VALUES ($1,'Dok',$2,'abc',$3) RETURNING id::text`,
			env.OrgID, fileID, status).Scan(&id))
		return id
	}
	sig := func(docID string, step int, user string, status string) {
		exec(t, env, `INSERT INTO document_signatures (org_id, document_id, signer_user_id, step_order, status) VALUES ($1,$2,$3,$4,$5)`, env.OrgID, docID, user, step, status)
	}
	d1 := doc("signing") // giliran ketua; bendahara menunggu
	sig(d1, 1, ku.ID.String(), "pending")
	sig(d1, 2, bu.ID.String(), "pending")
	d2 := doc("signing") // ketua sudah; giliran bendahara
	sig(d2, 1, ku.ID.String(), "signed")
	sig(d2, 2, bu.ID.String(), "pending")
	d3 := doc("declined") // tidak dihitung
	sig(d3, 1, ku.ID.String(), "pending")

	count := func(c *testutil.Client, key string) int {
		var n int
		require.NoError(t, json.Unmarshal(get(t, c)[key], &n))
		return n
	}
	require.Equal(t, 1, count(ketua, "my_pending_signatures"))
	require.Equal(t, 1, count(bend, "my_pending_signatures")) // hanya d2

	// disposisi: pending & dibaca dihitung, selesai tidak
	exec(t, env, `INSERT INTO letters_in (org_id, agenda_no, category, letter_date, received_date, sender, subject) VALUES ($1,'1','lainnya','2026-12-01','2026-12-01','X','S')`, env.OrgID)
	var letter string
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT id::text FROM letters_in WHERE org_id=$1`, env.OrgID).Scan(&letter))
	for _, st := range []string{"pending", "dibaca", "selesai"} {
		exec(t, env, `INSERT INTO dispositions (org_id, letter_in_id, from_user_id, to_user_id, instruction, status) VALUES ($1,$2,$3,$4,'x',$5)`, env.OrgID, letter, su.ID, ku.ID, st)
	}
	require.Equal(t, 2, count(ketua, "my_pending_dispositions"))
	require.Equal(t, 0, count(sec, "my_pending_dispositions"))
}
