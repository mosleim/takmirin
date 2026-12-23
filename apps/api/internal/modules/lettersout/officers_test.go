package lettersout_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/modules/lettersout"
	"github.com/takmirin/api/internal/modules/lettersout/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/testutil"
)

func insertID(t *testing.T, env *testutil.Env, query string, args ...any) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, env.Pool.QueryRow(context.Background(), query+" RETURNING id", args...).Scan(&id))
	return id
}

func addPeriod(t *testing.T, env *testutil.Env, org uuid.UUID, active bool) uuid.UUID {
	return insertID(t, env, `INSERT INTO periods (org_id, name, start_date, end_date, is_active) VALUES ($1,'P','2026-01-01','2029-12-31',$2)`, org, active)
}

func addPosition(t *testing.T, env *testutil.Env, org, period uuid.UUID, title string, order int) uuid.UUID {
	return insertID(t, env, `INSERT INTO positions (org_id, period_id, title, sort_order) VALUES ($1,$2,$3,$4)`, org, period, title, order)
}

// addHolder pemegang nama luar; end kosong = masih menjabat.
func addHolder(t *testing.T, env *testutil.Env, org, position uuid.UUID, name string, order int, end string) uuid.UUID {
	return insertID(t, env, `INSERT INTO position_assignments (org_id, position_id, holder_name, sort_order, start_date, end_date)
		VALUES ($1,$2,$3,$4,'2026-01-01',NULLIF($5,'')::date)`, org, position, name, order, end)
}

func addMemberHolder(t *testing.T, env *testutil.Env, position uuid.UUID, name string, order int) uuid.UUID {
	m := insertID(t, env, `INSERT INTO members (org_id, full_name) VALUES ($1,$2)`, env.OrgID, name)
	insertID(t, env, `INSERT INTO position_assignments (org_id, position_id, member_id, sort_order, start_date) VALUES ($1,$2,$3,$4,'2026-01-01')`,
		env.OrgID, position, m, order)
	return m
}

func exec(t *testing.T, env *testutil.Env, query string, args ...any) {
	t.Helper()
	_, err := env.Pool.Exec(context.Background(), query, args...)
	require.NoError(t, err)
}

// capture service yang mencatat HTML terakhir yang dicetak.
type capture struct {
	svc    *lettersout.Service
	claims pauth.Claims
	html   string
}

func newCapture(env *testutil.Env, a actor) *capture {
	c := &capture{svc: lettersout.NewService(env.Deps), claims: pauth.Claims{UserID: a.u.ID, OrgID: env.OrgID, Role: a.u.Role}}
	c.svc.SetPDFRenderer(func(_ context.Context, h string) ([]byte, error) {
		c.html = h
		return []byte("%PDF-1.4 tes"), nil
	})
	return c
}

func (c *capture) preview(t *testing.T, id uuid.UUID) string {
	t.Helper()
	_, err := c.svc.Preview(context.Background(), c.claims.OrgID, id)
	require.NoError(t, err)
	return c.html
}

func (c *capture) approve(t *testing.T, id uuid.UUID) string {
	t.Helper()
	_, err := c.svc.Approve(pauth.WithClaims(context.Background(), c.claims), c.claims, id)
	require.NoError(t, err)
	return c.html
}

func bodied(signers []string, body string) map[string]any {
	b := letterBody("UM", "2026-12-18", signers)
	b["body_html"] = body
	return b
}

// Pemegang diambil dari periode aktif organisasi sendiri, urutan pertama, yang masih menjabat.
func TestOfficerNamesFromActivePeriod(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")
	ketua := login(env, "ketua")
	org := env.OrgID
	active := addPeriod(t, env, org, true)
	old := addPeriod(t, env, org, false)
	other := env.CreateOrg("org-lain")
	otherPeriod := addPeriod(t, env, other, true)

	addHolder(t, env, other, addPosition(t, env, other, otherPeriod, "Ketua", 0), "Orang Lain", 0, "")
	addHolder(t, env, other, addPosition(t, env, other, otherPeriod, "Penasihat", 0), "Orang Lain", 0, "")
	addHolder(t, env, org, addPosition(t, env, org, old, "Penasihat", 0), "Periode Lama", 0, "")

	chief := addPosition(t, env, org, active, "Ketua", 1)
	addHolder(t, env, org, chief, "Sudah Selesai", 0, "2020-01-01")
	addHolder(t, env, org, chief, "Urutan Kedua", 2, "")
	addMemberHolder(t, env, chief, "Anggota Pertama", 1)

	treasurer := addPosition(t, env, org, active, "Bendahara", 2)
	gone := addMemberHolder(t, env, treasurer, "Anggota Terhapus", 0)
	exec(t, env, `UPDATE members SET deleted_at = now() WHERE id = $1`, gone)
	removed := addHolder(t, env, org, treasurer, "Penugasan Terhapus", 1, "")
	exec(t, env, `UPDATE position_assignments SET deleted_at = now() WHERE id = $1`, removed)
	dropped := addPosition(t, env, org, active, "Humas", 0)
	addHolder(t, env, org, dropped, "Jabatan Terhapus", 0, "")
	exec(t, env, `UPDATE positions SET deleted_at = now() WHERE id = $1`, dropped)

	// jabatan kembar: sort_order jabatan menentukan
	addHolder(t, env, org, addPosition(t, env, org, active, "Imam", 9), "Imam Belakang", 0, "")
	addHolder(t, env, org, addPosition(t, env, org, active, "Imam", 3), "Imam Depan", 0, "")

	l := create(t, sec.c, bodied(ids(ketua), "<p>{{nomor}}|{{nama:ketua}}|{{nama:Penasihat}}|{{nama:Bendahara}}|{{nama:Humas}}|{{nama:Imam}}</p>"))
	got := newCapture(env, sec).preview(t, l.Id)
	require.Contains(t, got, "|Anggota Pertama|(Penasihat: belum terisi)|(Bendahara: belum terisi)|(Humas: belum terisi)|Imam Depan</p>")
}

// "Hari ini" mengikuti zona waktu organisasi: akhir jabatan hari ini masih berlaku.
func TestOfficerEndDateUsesOrgTimezone(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")
	period := addPeriod(t, env, env.OrgID, true)
	pos := addPosition(t, env, env.OrgID, period, "Ketua", 0)
	var today string // di Pago Pago (UTC-11), selalu sehari atau dua di belakang Kiritimati (UTC+14)
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT (now() AT TIME ZONE 'Pacific/Pago_Pago')::date::text`).Scan(&today))
	addHolder(t, env, env.OrgID, pos, "Fulan", 0, today)
	l := create(t, sec.c, bodied(ids(), "<p>{{nama:Ketua}}</p>"))
	c := newCapture(env, sec)

	setSetting(t, env, "timezone", "Pacific/Pago_Pago")
	require.Contains(t, c.preview(t, l.Id), "<p>Fulan</p>")
	setSetting(t, env, "timezone", "Pacific/Kiritimati")
	require.Contains(t, c.preview(t, l.Id), "<p>(Ketua: belum terisi)</p>")
}

// Pengganti yang baru mulai di masa depan belum dicetak; mulai hari ini (zona organisasi) sudah berlaku.
func TestOfficerStartDateUsesOrgTimezone(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")
	period := addPeriod(t, env, env.OrgID, true)
	pos := addPosition(t, env, env.OrgID, period, "Ketua", 0)
	next := addHolder(t, env, env.OrgID, pos, "Pengganti", 0, "")
	addHolder(t, env, env.OrgID, pos, "Fulan", 1, "")
	exec(t, env, `UPDATE position_assignments SET start_date = (now() AT TIME ZONE 'Pacific/Kiritimati')::date WHERE id = $1`, next)
	l := create(t, sec.c, bodied(ids(), "<p>{{nama:Ketua}}</p>"))
	c := newCapture(env, sec)

	setSetting(t, env, "timezone", "Pacific/Pago_Pago") // tanggal mulai masih besok atau lusa
	require.Contains(t, c.preview(t, l.Id), "<p>Fulan</p>")
	setSetting(t, env, "timezone", "Pacific/Kiritimati")
	require.Contains(t, c.preview(t, l.Id), "<p>Pengganti</p>")
}

func TestUnfilledOfficerBlocksSubmitAndApprove(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")
	ketua := login(env, "ketua")
	body := `<table data-layout="ttd"><tbody><tr><td><p>{{nama:Ketua Dakwah &amp; Pendidikan}}</p></td><td><p>{{nama:Qari'}} {{nama:qari'}}</p></td></tr></tbody></table>`

	// sah di templat dan surat
	tpl := createTemplate(t, sec.c, body)
	require.Contains(t, tpl.BodyHtml, `data-layout="ttd"`)
	require.Contains(t, problemFields(t, sec.c.POST("/letter-templates",
		map[string]any{"name": "T", "code": "UM", "body_html": "<p>{{nama:}}</p>"})), "body_html")
	l := create(t, sec.c, fromTemplate(tpl, ids(ketua), nil))
	require.Contains(t, l.BodyHtml, `data-layout="ttd"`)
	path := "/letters-out/" + l.Id.String()

	// tanpa periode aktif: pratinjau jalan, pengajuan ditolak dengan menyebut tiap jabatan sekali
	require.Equal(t, 200, sec.c.GET(path+"/preview").Code)
	r := sec.c.POST(path+"/submit", nil)
	testutil.AssertProblem(t, r, 422, "VALIDATION_ERROR")
	var p problemResp
	r.JSON(t, &p)
	require.Len(t, p.Errors, 2)
	for i, title := range []string{"Ketua Dakwah & Pendidikan", "Qari'"} {
		require.Equal(t, "body_html", p.Errors[i].Field)
		require.Equal(t, "Jabatan "+title+" belum terisi di periode aktif", p.Errors[i].Message)
	}

	period := addPeriod(t, env, env.OrgID, true)
	addHolder(t, env, env.OrgID, addPosition(t, env, env.OrgID, period, "Ketua Dakwah & Pendidikan", 0), "Fulan", 0, "")
	qari := addHolder(t, env, env.OrgID, addPosition(t, env, env.OrgID, period, "Qari'", 1), "Fulan Qari", 0, "")
	submit(t, sec.c, l.Id)

	// pemegang hilang setelah diajukan: persetujuan ditolak, tidak ada nomor terpakai
	exec(t, env, `UPDATE position_assignments SET deleted_at = now() WHERE id = $1`, qari)
	errs := problemFields(t, approve(sec.c, l.Id))
	require.Equal(t, map[string]string{"body_html": "Jabatan Qari' belum terisi di periode aktif"}, errs)
	require.Equal(t, api.LetterOutStatus("review"), get(t, sec.c, l.Id).Status)
	require.Equal(t, 0, counter(t, env, "letters_out", "2026"))

	exec(t, env, `UPDATE position_assignments SET deleted_at = NULL WHERE id = $1`, qari)
	got := newCapture(env, sec).approve(t, l.Id)
	require.Contains(t, got, `<table data-layout="ttd"><tbody><tr><td><p>Fulan</p></td><td><p>Fulan Qari Fulan Qari</p></td></tr></tbody></table>`)
}

// Isian opsional kosong: "……" di pratinjau, kosong pada PDF resmi.
func TestBlankFieldPreviewVersusApproved(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")
	ketua := login(env, "ketua")
	tpl := createTemplate(t, sec.c, "<p>{{nomor}}[{{isian.catatan}}]</p>", field("catatan", "text", false))
	l := toReview(t, sec.c, fromTemplate(tpl, ids(ketua), nil))
	c := newCapture(env, sec)
	require.Contains(t, c.preview(t, l.Id), "[……]</p>")
	got := c.approve(t, l.Id)
	require.Contains(t, got, "[]</p>")
	require.NotContains(t, got, "……")
}
