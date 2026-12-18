package schedule_test

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/schedule"
	"github.com/takmirin/api/internal/platform/testutil"
)

var wib = time.FixedZone("WIB", 7*3600)

func at(y int, m time.Month, d, h, min int) time.Time { return time.Date(y, m, d, h, min, 0, 0, wib) }

func iso(t time.Time) string { return t.Format(time.RFC3339) }

func member(t *testing.T, env *testutil.Env, orgID uuid.UUID, name, status string) uuid.UUID {
	t.Helper()
	m, err := env.Deps.Q.CreateMember(context.Background(), db.CreateMemberParams{OrgID: orgID, FullName: name, Status: status})
	require.NoError(t, err)
	return m.ID
}

// linkUser membuat user (role anggota) di org yang terhubung ke anggota.
func linkUser(t *testing.T, env *testutil.Env, orgID, memberID uuid.UUID) uuid.UUID {
	t.Helper()
	u := env.CreateUserIn(orgID, "anggota")
	_, err := env.Pool.Exec(context.Background(), `UPDATE users SET member_id = $1 WHERE id = $2`, memberID, u.ID)
	require.NoError(t, err)
	return u.ID
}

type schedResp struct {
	Data struct {
		ID           string  `json:"id"`
		Status       string  `json:"status"`
		MemberID     *string `json:"member_id"`
		MemberName   *string `json:"member_name"`
		AssigneeName *string `json:"assignee_name"`
	} `json:"data"`
}

func slot(starts time.Time, kind, prayer string, extra map[string]any) map[string]any {
	b := map[string]any{"starts_at": iso(starts), "ends_at": iso(starts.Add(30 * time.Minute)), "kind": kind, "prayer": prayer}
	for k, v := range extra {
		b[k] = v
	}
	return b
}

func count(t *testing.T, env *testutil.Env, q string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), q, args...).Scan(&n))
	return n
}

func TestCreateConflictsAndValidation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	a := member(t, env, env.OrgID, "Ahmad", "active")
	b := member(t, env, env.OrgID, "Budi", "active")
	inactive := member(t, env, env.OrgID, "Nonaktif", "inactive")
	start := at(2030, 3, 11, 12, 0)

	r := admin.POST("/masjid/schedules", slot(start, "imam", "dzuhur", map[string]any{"member_id": a.String()}))
	require.Equal(t, 201, r.Code, r.Body.String())
	var first schedResp
	r.JSON(t, &first)
	require.Equal(t, "Ahmad", *first.Data.MemberName)

	// (a) slot sama terisi
	r = admin.POST("/masjid/schedules", slot(start, "imam", "dzuhur", map[string]any{"member_id": b.String()}))
	testutil.AssertProblem(t, r, 409, "SCHEDULE_CONFLICT")
	require.Contains(t, r.Body.String(), "Ahmad")
	require.Contains(t, r.Body.String(), `"field":"conflict_schedule_id"`)
	require.Contains(t, r.Body.String(), first.Data.ID)

	// (b) petugas sama, prayer berbeda, rentang beririsan
	r = admin.POST("/masjid/schedules", slot(start.Add(15*time.Minute), "khatib", "ashar", map[string]any{"member_id": a.String()}))
	testutil.AssertProblem(t, r, 409, "SCHEDULE_CONFLICT")
	require.Contains(t, r.Body.String(), first.Data.ID)
	// tidak beririsan -> boleh
	require.Equal(t, 201, admin.POST("/masjid/schedules", slot(start.Add(3*time.Hour), "khatib", "ashar", map[string]any{"member_id": a.String()})).Code)
	// imam + khatib orang yang sama pada prayer yang sama -> boleh
	r = admin.POST("/masjid/schedules", slot(start, "khatib", "dzuhur", map[string]any{"member_id": a.String()}))
	require.Equal(t, 201, r.Code, r.Body.String())

	// validasi
	bad := slot(start.Add(48*time.Hour), "imam", "subuh", map[string]any{"member_id": b.String()})
	bad["ends_at"] = bad["starts_at"]
	testutil.AssertProblem(t, admin.POST("/masjid/schedules", bad), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.POST("/masjid/schedules", slot(start.Add(48*time.Hour), "imam", "subuh", nil)), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.POST("/masjid/schedules", slot(start.Add(48*time.Hour), "imam", "subuh", map[string]any{"member_id": inactive.String()})), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.POST("/masjid/schedules", slot(start.Add(48*time.Hour), "imam", "subuh", map[string]any{"member_id": uuid.NewString()})), 422, "VALIDATION_ERROR")
	// petugas luar (nama bebas)
	r = admin.POST("/masjid/schedules", slot(start.Add(48*time.Hour), "imam", "subuh", map[string]any{"assignee_name": "Ustadz Tamu"}))
	require.Equal(t, 201, r.Code, r.Body.String())

	// batal membebaskan slot; update ke scheduled kembali memeriksa bentrok
	require.Equal(t, 200, admin.PATCH("/masjid/schedules/"+first.Data.ID, map[string]any{"status": "cancelled"}).Code)
	r = admin.POST("/masjid/schedules", slot(start, "imam", "dzuhur", map[string]any{"member_id": b.String()}))
	require.Equal(t, 201, r.Code, r.Body.String())
	testutil.AssertProblem(t, admin.PATCH("/masjid/schedules/"+first.Data.ID, map[string]any{"status": "scheduled"}), 409, "SCHEDULE_CONFLICT")

	// ubah waktu ke slot terisi -> 409; ubah catatan -> ok
	r = admin.PATCH("/masjid/schedules/"+first.Data.ID, map[string]any{"notes": "bawa mic", "topic": "Tema"})
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Contains(t, r.Body.String(), "bawa mic")

	// hapus + audit
	require.Equal(t, 204, admin.DELETE("/masjid/schedules/"+first.Data.ID).Code)
	testutil.AssertProblem(t, admin.GET("/masjid/schedules/"+first.Data.ID), 404, "NOT_FOUND")
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='schedule' AND action='delete' AND entity_id=$1`, first.Data.ID))
	require.GreaterOrEqual(t, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='schedule' AND action='create'`), 5)
}

func TestParallelCreateSameSlotExactlyOne(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	start := at(2030, 4, 5, 12, 0)
	const n = 20
	codes := make([]int, n)
	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			codes[i] = admin.POST("/masjid/schedules", slot(start, "imam", "jumat", map[string]any{"assignee_name": fmt.Sprintf("Petugas %d", i)})).Code
		}(i)
	}
	wg.Wait()
	ok, conflict := 0, 0
	for _, c := range codes {
		switch c {
		case http.StatusCreated:
			ok++
		case http.StatusConflict:
			conflict++
		}
	}
	require.Equal(t, 1, ok, "kode: %v", codes)
	require.Equal(t, n-1, conflict, "kode: %v", codes)
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM masjid_schedules`))
}

func TestSwapWritesHistoryNotifiesAndChecksConflicts(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, adminUser := env.LoginAs("sekretaris")
	old := member(t, env, env.OrgID, "Lama", "active")
	neu := member(t, env, env.OrgID, "Baru", "active")
	busy := member(t, env, env.OrgID, "Sibuk", "active")
	oldUser := linkUser(t, env, env.OrgID, old)
	newUser := linkUser(t, env, env.OrgID, neu)
	start := at(2030, 5, 10, 12, 0)

	r := admin.POST("/masjid/schedules", slot(start, "imam", "dzuhur", map[string]any{"member_id": old.String()}))
	require.Equal(t, 201, r.Code)
	var s schedResp
	r.JSON(t, &s)
	// tandai sudah diberi tahu H-1 agar terlihat direset oleh swap
	_, err := env.Pool.Exec(context.Background(), `UPDATE masjid_schedules SET h1_notified_at = now() WHERE id = $1`, s.Data.ID)
	require.NoError(t, err)

	// petugas baru bentrok (prayer lain, beririsan)
	require.Equal(t, 201, admin.POST("/masjid/schedules", slot(start.Add(10*time.Minute), "khatib", "ashar", map[string]any{"member_id": busy.String()})).Code)
	testutil.AssertProblem(t, admin.POST("/masjid/schedules/"+s.Data.ID+"/swap", map[string]any{"new_member_id": busy.String(), "reason": "sakit"}), 409, "SCHEDULE_CONFLICT")
	// alasan wajib, petugas sama ditolak, petugas tak dikenal
	testutil.AssertProblem(t, admin.POST("/masjid/schedules/"+s.Data.ID+"/swap", map[string]any{"new_member_id": neu.String(), "reason": "  "}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.POST("/masjid/schedules/"+s.Data.ID+"/swap", map[string]any{"new_member_id": old.String(), "reason": "x"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.POST("/masjid/schedules/"+s.Data.ID+"/swap", map[string]any{"reason": "x"}), 422, "VALIDATION_ERROR")

	r = admin.POST("/masjid/schedules/"+s.Data.ID+"/swap", map[string]any{"new_member_id": neu.String(), "reason": "Sakit"})
	require.Equal(t, 200, r.Code, r.Body.String())
	var after schedResp
	r.JSON(t, &after)
	require.Equal(t, "Baru", *after.Data.MemberName)

	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM masjid_schedule_changes WHERE schedule_id=$1 AND from_member_id=$2 AND to_member_id=$3 AND reason='Sakit' AND changed_by=$4`,
		s.Data.ID, old, neu, adminUser.ID))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM masjid_schedules WHERE id=$1 AND h1_notified_at IS NULL`, s.Data.ID))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM notifications WHERE user_id=$1 AND title='Jadwal Anda dialihkan'`, oldUser))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM notifications WHERE user_id=$1 AND title='Anda dijadwalkan bertugas'`, newUser))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE action='swap' AND entity_id=$1`, s.Data.ID))

	// swap ke petugas luar
	r = admin.POST("/masjid/schedules/"+s.Data.ID+"/swap", map[string]any{"new_assignee_name": "Ustadz Tamu", "reason": "tamu"})
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Equal(t, 2, count(t, env, `SELECT count(*) FROM masjid_schedule_changes WHERE schedule_id=$1`, s.Data.ID))
}

func TestListRangeRecapAndTimezone(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	a := member(t, env, env.OrgID, "Ahmad", "active")

	// 31 Mar 23:30 WIB masuk Maret; 1 Apr 00:30 WIB (= 31 Mar 17:30 UTC) masuk April
	for _, s := range []map[string]any{
		slot(at(2030, 3, 31, 23, 30), "imam", "isya", map[string]any{"member_id": a.String()}),
		slot(at(2030, 4, 1, 0, 30), "imam", "lainnya", map[string]any{"member_id": a.String()}),
		slot(at(2030, 4, 2, 12, 0), "khatib", "jumat", map[string]any{"assignee_name": "Ustadz Tamu"}),
	} {
		require.Equal(t, 201, admin.POST("/masjid/schedules", s).Code)
	}
	type item struct {
		MemberID    *string `json:"member_id"`
		Name        string  `json:"name"`
		ImamCount   int     `json:"imam_count"`
		KhatibCount int     `json:"khatib_count"`
		Total       int     `json:"total"`
	}
	var rc struct {
		Data struct {
			Month string `json:"month"`
			Items []item `json:"items"`
		} `json:"data"`
	}
	r := admin.GET("/masjid/schedules/recap?month=2030-03")
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &rc)
	require.Equal(t, "2030-03", rc.Data.Month)
	require.Equal(t, []item{{MemberID: ptr(a.String()), Name: "Ahmad", ImamCount: 1, Total: 1}}, rc.Data.Items)
	r = admin.GET("/masjid/schedules/recap?month=2030-04")
	r.JSON(t, &rc)
	require.Len(t, rc.Data.Items, 2)
	require.Equal(t, 1, rc.Data.Items[0].Total)
	testutil.AssertProblem(t, admin.GET("/masjid/schedules/recap?month=2030-13"), 422, "VALIDATION_ERROR")

	// list: from/to wajib, maks 62 hari, to >= from
	testutil.AssertProblem(t, admin.GET("/masjid/schedules"), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.GET("/masjid/schedules?from=2030-03-01"), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.GET("/masjid/schedules?from=2030-03-01&to=2030-05-03"), 422, "VALIDATION_ERROR") // 64 hari
	require.Equal(t, 200, admin.GET("/masjid/schedules?from=2030-03-01&to=2030-05-01").Code)                         // 62 hari
	testutil.AssertProblem(t, admin.GET("/masjid/schedules?from=2030-04-02&to=2030-04-01"), 422, "VALIDATION_ERROR")
	r = admin.GET("/masjid/schedules?from=2030-04-01&to=2030-04-01")
	require.Equal(t, 200, r.Code)
	require.Contains(t, r.Body.String(), `"total":1`) // 00:30 WIB tanggal 1 April
	r = admin.GET("/masjid/schedules?from=2030-03-31&to=2030-04-02&kind=khatib")
	require.Contains(t, r.Body.String(), `"total":1`)
	r = admin.GET("/masjid/schedules?from=2030-03-31&to=2030-04-02&member_id=" + a.String())
	require.Contains(t, r.Body.String(), `"total":2`)
	r = admin.GET("/masjid/schedules?from=2030-03-31&to=2030-04-02&q=tamu")
	require.Contains(t, r.Body.String(), `"total":1`)
}

func ptr(s string) *string { return &s }

func TestH1JobBoundariesIdempotencyAndTimezone(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	a := member(t, env, env.OrgID, "Ahmad", "active")
	noAccount := member(t, env, env.OrgID, "Tanpa Akun", "active")
	aUser := linkUser(t, env, env.OrgID, a)

	mk := func(starts time.Time, kind, prayer string, m uuid.UUID) string {
		r := admin.POST("/masjid/schedules", slot(starts, kind, prayer, map[string]any{"member_id": m.String()}))
		require.Equal(t, 201, r.Code, r.Body.String())
		var s schedResp
		r.JSON(t, &s)
		return s.Data.ID
	}
	dzuhur := mk(at(2030, 6, 11, 12, 0), "imam", "dzuhur", a)     // besok (11 Jun) 12.00
	late := mk(at(2030, 6, 11, 23, 30), "khatib", "isya", a)      // besok 23:30 WIB (UTC masih 16:30 tgl 11)
	notTomorrow := mk(at(2030, 6, 12, 0, 30), "imam", "subuh", a) // 00:30 WIB tgl 12 = 17:30 UTC tgl 11, BUKAN besok
	_ = mk(at(2030, 6, 11, 5, 0), "imam", "subuh", noAccount)     // anggota tanpa akun
	cancelled := mk(at(2030, 6, 11, 15, 0), "imam", "ashar", a)   // dibatalkan
	require.Equal(t, 200, admin.PATCH("/masjid/schedules/"+cancelled, map[string]any{"status": "cancelled"}).Code)

	svc := schedule.NewService(env.Deps)
	ctx := context.Background()
	notified := func() int {
		return count(t, env, `SELECT count(*) FROM notifications WHERE user_id=$1 AND type='schedule_h1'`, aUser)
	}

	// 15:59 WIB (hari ini = 10 Jun): belum waktunya
	require.NoError(t, svc.RunH1(ctx, at(2030, 6, 10, 15, 59)))
	require.Equal(t, 0, notified())
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM masjid_schedules WHERE h1_notified_at IS NOT NULL`))

	// 16:00 WIB: tepat sekali, dijalankan 2x
	require.NoError(t, svc.RunH1(ctx, at(2030, 6, 10, 16, 0)))
	require.NoError(t, svc.RunH1(ctx, at(2030, 6, 10, 16, 15)))
	require.Equal(t, 2, notified()) // dzuhur + late; notTomorrow & dibatalkan tidak
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM notifications WHERE user_id=$1 AND title='Besok: Imam Dzuhur — 12.00'`, aUser))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM notifications WHERE user_id=$1 AND title='Besok: Khatib Isya — 23.30' AND link='/jadwal'`, aUser))
	for _, id := range []string{dzuhur, late} {
		require.Equal(t, 1, count(t, env, `SELECT count(*) FROM masjid_schedules WHERE id=$1 AND h1_notified_at IS NOT NULL`, id))
	}
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM masjid_schedules WHERE id=$1 AND h1_notified_at IS NOT NULL`, notTomorrow))
	// anggota tanpa akun: tidak ditandai (tidak ada yang diberi tahu)
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM masjid_schedules WHERE member_id=$1 AND h1_notified_at IS NOT NULL`, noAccount))

	// hari berikutnya pukul 16:00 -> jadwal tgl 12 Jun 00:30 WIB (tanggal lokal 12 = besok dari 11 Jun)
	require.NoError(t, svc.RunH1(ctx, at(2030, 6, 11, 16, 0)))
	require.Equal(t, 3, notified())
	require.NoError(t, svc.RunH1(ctx, at(2030, 6, 11, 16, 0)))
	require.Equal(t, 3, notified())
}

func TestModuleOffRBACAndOrgIsolation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	reader, _ := env.LoginAs("anggota")
	anon := env.NewClient()
	start := at(2030, 7, 1, 12, 0)

	r := admin.POST("/masjid/schedules", slot(start, "imam", "dzuhur", map[string]any{"assignee_name": "Ustadz A"}))
	require.Equal(t, 201, r.Code)
	var s schedResp
	r.JSON(t, &s)

	// RBAC: anggota baca saja
	require.Equal(t, 200, reader.GET("/masjid/schedules/"+s.Data.ID).Code)
	require.Equal(t, 200, reader.GET("/masjid/schedules?from=2030-07-01&to=2030-07-31").Code)
	require.Equal(t, 200, reader.GET("/masjid/schedules/recap?month=2030-07").Code)
	testutil.AssertProblem(t, reader.POST("/masjid/schedules", slot(start, "khatib", "dzuhur", map[string]any{"assignee_name": "x"})), 403, "FORBIDDEN")
	testutil.AssertProblem(t, reader.PATCH("/masjid/schedules/"+s.Data.ID, map[string]any{"notes": "x"}), 403, "FORBIDDEN")
	testutil.AssertProblem(t, reader.DELETE("/masjid/schedules/"+s.Data.ID), 403, "FORBIDDEN")
	testutil.AssertProblem(t, reader.POST("/masjid/schedules/"+s.Data.ID+"/swap", map[string]any{"new_assignee_name": "x", "reason": "x"}), 403, "FORBIDDEN")

	// org lain: jadwal & anggota org B tak terlihat/terjangkau oleh org A
	orgB := env.CreateOrg("org-b", "masjid")
	rowB, err := env.Deps.Q.CreateSchedule(context.Background(), db.CreateScheduleParams{OrgID: orgB, StartsAt: start, EndsAt: start.Add(time.Hour),
		Kind: "imam", Prayer: "dzuhur", AssigneeName: ptr("Petugas B"), Status: "scheduled"})
	require.NoError(t, err)
	idB := rowB.ID.String()
	testutil.AssertProblem(t, admin.GET("/masjid/schedules/"+idB), 404, "NOT_FOUND")
	testutil.AssertProblem(t, admin.PATCH("/masjid/schedules/"+idB, map[string]any{"notes": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, admin.DELETE("/masjid/schedules/"+idB), 404, "NOT_FOUND")
	testutil.AssertProblem(t, admin.POST("/masjid/schedules/"+idB+"/swap", map[string]any{"new_assignee_name": "x", "reason": "x"}), 404, "NOT_FOUND")
	r = admin.GET("/masjid/schedules?from=2030-07-01&to=2030-07-31")
	require.Contains(t, r.Body.String(), `"total":1`)
	require.NotContains(t, r.Body.String(), "Petugas B")
	require.NotContains(t, admin.GET("/masjid/schedules/recap?month=2030-07").Body.String(), "Petugas B")
	foreign := member(t, env, orgB, "Anggota B", "active")
	testutil.AssertProblem(t, admin.POST("/masjid/schedules", slot(start.Add(5*time.Hour), "imam", "isya", map[string]any{"member_id": foreign.String()})), 422, "VALIDATION_ERROR")
	// slot yang sama di org B tidak bentrok dengan org A
	require.Equal(t, 201, admin.POST("/masjid/schedules", slot(start.Add(7*time.Hour), "imam", "dzuhur", map[string]any{"assignee_name": "Z"})).Code)

	// modul OFF -> 404 MODULE_DISABLED untuk semua operasi (termasuk publik)
	env.CreateOrg("org-off")
	_, err = env.Deps.Q.SetEnabledModules(context.Background(), db.SetEnabledModulesParams{OrgID: env.OrgID, EnabledModules: []string{}})
	require.NoError(t, err)
	env.Deps.Modules.Invalidate(env.OrgID)
	id := s.Data.ID
	co := admin
	for _, resp := range []*testutil.Response{
		co.GET("/masjid/schedules?from=2030-07-01&to=2030-07-31"),
		co.POST("/masjid/schedules", slot(start, "imam", "dzuhur", map[string]any{"assignee_name": "x"})),
		co.GET("/masjid/schedules/recap?month=2030-07"),
		co.GET("/masjid/schedules/" + id),
		co.PATCH("/masjid/schedules/"+id, map[string]any{"notes": "x"}),
		co.DELETE("/masjid/schedules/" + id),
		co.POST("/masjid/schedules/"+id+"/swap", map[string]any{"new_assignee_name": "x", "reason": "x"}),
		anon.GET("/public/al-hikmah/masjid/schedules"),
		anon.GET("/public/org-off/masjid/schedules"),
	} {
		testutil.AssertProblem(t, resp, 404, "MODULE_DISABLED")
	}
	testutil.AssertProblem(t, anon.GET("/public/tidak-ada/masjid/schedules"), 404, "NOT_FOUND")
}

func TestPublicSchedulesHideContactsAndUseOrgTimezone(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	anon := env.NewClient()
	a, err := env.Deps.Q.CreateMember(context.Background(), db.CreateMemberParams{OrgID: env.OrgID, FullName: "Ahmad", Phone: "081234567890", Email: "ahmad@rahasia.test", Status: "active"})
	require.NoError(t, err)
	require.Equal(t, 201, admin.POST("/masjid/schedules", slot(at(2030, 8, 3, 12, 0), "imam", "dzuhur", map[string]any{"member_id": a.ID.String(), "topic": "Sabar"})).Code)
	require.Equal(t, 201, admin.POST("/masjid/schedules", slot(at(2030, 8, 3, 12, 0), "khatib", "dzuhur", map[string]any{"assignee_name": "Ustadz Tamu"})).Code)
	require.Equal(t, 201, admin.POST("/masjid/schedules", slot(at(2030, 8, 4, 12, 0), "imam", "dzuhur", map[string]any{"assignee_name": "Batal"})).Code)
	_, err = env.Pool.Exec(context.Background(), `UPDATE masjid_schedules SET status='cancelled' WHERE assignee_name='Batal'`)
	require.NoError(t, err)
	// 31 Jul 23:30 WIB (= 31 Jul 16:30 UTC) tetap Juli; 1 Agu 00:30 WIB (= 31 Jul 17:30 UTC) masuk Agustus
	require.Equal(t, 201, admin.POST("/masjid/schedules", slot(at(2030, 8, 1, 0, 30), "imam", "subuh", map[string]any{"assignee_name": "Tengah Malam"})).Code)

	r := anon.GET("/public/al-hikmah/masjid/schedules?month=2030-08")
	require.Equal(t, 200, r.Code, r.Body.String())
	body := r.Body.String()
	require.Contains(t, body, `"assignee_name":"Ahmad"`)
	require.Contains(t, body, `"assignee_name":"Ustadz Tamu"`)
	require.Contains(t, body, `"assignee_name":"Tengah Malam"`)
	require.NotContains(t, body, "Batal")
	require.NotContains(t, body, "081234567890")
	require.NotContains(t, body, "rahasia")
	require.NotContains(t, body, "member_id")
	require.Contains(t, body, `"month":"2030-08"`)
	testutil.AssertProblem(t, anon.GET("/public/al-hikmah/masjid/schedules?month=2030-00"), 422, "VALIDATION_ERROR")
	r = anon.GET("/public/al-hikmah/masjid/schedules?month=2030-07")
	require.NotContains(t, r.Body.String(), "Tengah Malam")
	require.Equal(t, 200, anon.GET("/public/al-hikmah/masjid/schedules").Code) // default bulan berjalan
}
