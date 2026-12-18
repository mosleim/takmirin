package lettersin_test

import (
	"context"
	"fmt"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/testutil"
)

type letterBody struct {
	Data struct {
		ID          string           `json:"id"`
		AgendaNo    string           `json:"agenda_no"`
		Status      string           `json:"status"`
		Attachments []map[string]any `json:"attachments"`
	} `json:"data"`
}

type dispBody struct {
	Data struct {
		ID          string  `json:"id"`
		Status      string  `json:"status"`
		Note        *string `json:"note"`
		CompletedAt *string `json:"completed_at"`
		ToUserName  string  `json:"to_user_name"`
	} `json:"data"`
}

func newLetter(subject string) map[string]any {
	return map[string]any{"sender": "Dinas Agama", "subject": subject, "letter_date": "2026-03-01", "received_date": "2026-03-02", "category": "undangan"}
}

func createLetter(t *testing.T, c *testutil.Client, subject string) letterBody {
	t.Helper()
	r := c.POST("/letters-in", newLetter(subject))
	require.Equal(t, 201, r.Code, r.Body.String())
	var b letterBody
	r.JSON(t, &b)
	return b
}

func pdf() []byte { return append([]byte("%PDF-1.4\n"), make([]byte, 64)...) }

func TestRBAC(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	bend, _ := env.LoginAs("bendahara")
	ang, _ := env.LoginAs("anggota")
	l := createLetter(t, sek, "Undangan rapat")

	require.Equal(t, 200, bend.GET("/letters-in").Code)
	require.Equal(t, 200, bend.GET("/letters-in/"+l.Data.ID).Code)
	testutil.AssertProblem(t, bend.POST("/letters-in", newLetter("x")), 403, "FORBIDDEN")
	testutil.AssertProblem(t, bend.PATCH("/letters-in/"+l.Data.ID, map[string]any{"subject": "y"}), 403, "FORBIDDEN")
	testutil.AssertProblem(t, bend.DELETE("/letters-in/"+l.Data.ID), 403, "FORBIDDEN")
	testutil.AssertProblem(t, bend.PATCH("/letters-in/"+l.Data.ID+"/status", map[string]any{"status": "diproses"}), 403, "FORBIDDEN")
	testutil.AssertProblem(t, bend.POST("/letters-in/"+l.Data.ID+"/dispositions", map[string]any{"to_user_id": "00000000-0000-0000-0000-000000000001", "instruction": "x", "priority": "biasa"}), 403, "FORBIDDEN")
	testutil.AssertProblem(t, ang.GET("/letters-in"), 403, "FORBIDDEN")
	testutil.AssertProblem(t, ang.POST("/letters-in", newLetter("x")), 403, "FORBIDDEN")
	require.Equal(t, 200, ang.GET("/dispositions/mine").Code)
}

func TestAgendaNumberingSequentialAndConcurrent(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	first := createLetter(t, sek, "Pertama")
	require.Equal(t, "SM-2026-0001", first.Data.AgendaNo)
	require.Equal(t, "SM-2026-0002", createLetter(t, sek, "Kedua").Data.AgendaNo)
	other := newLetter("Tahun lain")
	other["received_date"] = "2027-01-05"
	r := sek.POST("/letters-in", other)
	require.Equal(t, 201, r.Code)
	var o letterBody
	r.JSON(t, &o)
	require.Equal(t, "SM-2027-0001", o.Data.AgendaNo)

	const n = 30
	// klien tidak aman-konkurensi: satu klien per goroutine dengan cookie sesi yang sama
	clients := make([]*testutil.Client, n)
	for i := range clients {
		clients[i] = env.NewClient()
		for _, name := range []string{"access_token", auth.CookieCSRF} {
			clients[i].SetCookie(name, sek.Cookie(name))
		}
	}
	nums := make([]string, n)
	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			resp := clients[i].POST("/letters-in", newLetter(fmt.Sprintf("Paralel %d", i)))
			var b letterBody
			if resp.Code == 201 {
				resp.JSON(t, &b)
			}
			nums[i] = b.Data.AgendaNo
		}()
	}
	wg.Wait()
	seen := map[string]bool{}
	for _, no := range nums {
		require.NotEmpty(t, no)
		require.False(t, seen[no], "nomor ganda %s", no)
		seen[no] = true
	}
	for i := 3; i < 3+n; i++ {
		require.True(t, seen[fmt.Sprintf("SM-2026-%04d", i)], "nomor bolong: %d", i)
	}
}

func TestListFilterSearchSort(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	createLetter(t, sek, "Undangan Maulid")
	b := newLetter("Permohonan bantuan")
	b["category"], b["received_date"], b["sender"] = "permohonan", "2026-04-10", "Warga RT 03"
	require.Equal(t, 201, sek.POST("/letters-in", b).Code)

	var list struct {
		Data []map[string]any `json:"data"`
		Meta struct{ Total int }
	}
	read := func(path string) {
		list.Data = nil
		r := sek.GET(path)
		require.Equal(t, 200, r.Code, r.Body.String())
		r.JSON(t, &list)
	}
	read("/letters-in?q=maulid")
	require.Len(t, list.Data, 1)
	read("/letters-in?q=warga")
	require.Len(t, list.Data, 1)
	read("/letters-in?q=SM-2026-0002")
	require.Len(t, list.Data, 1)
	read("/letters-in?category=permohonan")
	require.Len(t, list.Data, 1)
	read("/letters-in?from=2026-04-01&to=2026-04-30")
	require.Len(t, list.Data, 1)
	read("/letters-in?status=arsip")
	require.Len(t, list.Data, 0)
	read("/letters-in?sort=agenda_no")
	require.Equal(t, "SM-2026-0001", list.Data[0]["agenda_no"])
	read("/letters-in")
	require.Equal(t, "SM-2026-0002", list.Data[0]["agenda_no"]) // received_date terbaru dahulu
	testutil.AssertProblem(t, sek.GET("/letters-in?sort=sender"), 422, "VALIDATION_ERROR")
}

func TestStatusTransitions(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	id := createLetter(t, sek, "Status").Data.ID
	set := func(s string) *testutil.Response {
		return sek.PATCH("/letters-in/"+id+"/status", map[string]any{"status": s})
	}
	testutil.AssertProblem(t, set("selesai"), 409, "INVALID_STATE") // loncat
	testutil.AssertProblem(t, set("baru"), 409, "INVALID_STATE")    // sama
	require.Equal(t, 200, set("diproses").Code)
	require.Equal(t, 200, set("baru").Code) // mundur satu langkah
	for _, s := range []string{"diproses", "didisposisi", "selesai", "arsip"} {
		r := set(s)
		require.Equal(t, 200, r.Code, r.Body.String())
	}
	testutil.AssertProblem(t, set("selesai"), 409, "INVALID_STATE") // tidak mundur dari arsip
}

func TestUpdateAndDeleteGuard(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	rcpt := env.CreateUser("anggota")
	id := createLetter(t, sek, "Ubah").Data.ID

	r := sek.PATCH("/letters-in/"+id, map[string]any{"subject": "Diubah", "letter_number": "123/A"})
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Contains(t, r.Body.String(), "Diubah")
	testutil.AssertProblem(t, sek.PATCH("/letters-in/"+id, map[string]any{}), 422, "VALIDATION_ERROR")

	dr := sek.POST("/letters-in/"+id+"/dispositions", map[string]any{"to_user_id": rcpt.ID, "instruction": "Tindak lanjuti", "priority": "segera"})
	require.Equal(t, 201, dr.Code, dr.Body.String())
	testutil.AssertProblem(t, sek.DELETE("/letters-in/"+id), 409, "CONFLICT")

	var d dispBody
	dr.JSON(t, &d)
	for _, s := range []string{"dibaca", "selesai"} {
		c := env.NewClient()
		c.Login(rcpt.Email, rcpt.Password)
		require.Equal(t, 200, c.PATCH("/dispositions/"+d.Data.ID, map[string]any{"status": s}).Code)
	}
	require.Equal(t, 204, sek.DELETE("/letters-in/"+id).Code)
	testutil.AssertProblem(t, sek.GET("/letters-in/"+id), 404, "NOT_FOUND")
}

func TestDispositionFlow(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, sekU := env.LoginAs("sekretaris")
	rcpt, rcptU := env.LoginAs("anggota")
	rcpt2U := env.CreateUser("anggota")
	id := createLetter(t, sek, "Disposisi").Data.ID

	// penerima harus user aktif di org yang sama
	orgB := env.CreateOrg("org-b")
	foreign := env.CreateUserIn(orgB, "anggota")
	body := func(to any) map[string]any {
		return map[string]any{"to_user_id": to, "instruction": "Mohon hadir", "priority": "penting", "due_date": "2026-03-20"}
	}
	testutil.AssertProblem(t, sek.POST("/letters-in/"+id+"/dispositions", body(foreign.ID)), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, sek.POST("/letters-in/"+id+"/dispositions", map[string]any{"to_user_id": rcptU.ID, "instruction": "", "priority": "biasa"}), 422, "VALIDATION_ERROR")

	r1 := sek.POST("/letters-in/"+id+"/dispositions", body(rcptU.ID))
	require.Equal(t, 201, r1.Code, r1.Body.String())
	r2 := sek.POST("/letters-in/"+id+"/dispositions", body(rcpt2U.ID))
	require.Equal(t, 201, r2.Code, r2.Body.String())
	var d1, d2 dispBody
	r1.JSON(t, &d1)
	r2.JSON(t, &d2)

	var l letterBody
	sek.GET("/letters-in/"+id).JSON(t, &l)
	require.Equal(t, "didisposisi", l.Data.Status)

	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM notifications WHERE user_id=$1 AND title='Disposisi baru' AND link=$2`, rcptU.ID, "/surat/masuk/"+id).Scan(&n))
	require.Equal(t, 1, n)

	// mine
	var mine struct{ Data []map[string]any }
	rm := rcpt.GET("/dispositions/mine?status=pending")
	require.Equal(t, 200, rm.Code, rm.Body.String())
	rm.JSON(t, &mine)
	require.Len(t, mine.Data, 1)
	require.Equal(t, "Disposisi", mine.Data[0]["letter_subject"])
	require.Equal(t, 200, sek.GET("/letters-in/"+id+"/dispositions").Code)

	// penerima: tidak boleh loncat; orang lain 403
	testutil.AssertProblem(t, rcpt.PATCH("/dispositions/"+d1.Data.ID, map[string]any{"status": "selesai"}), 409, "INVALID_STATE")
	other, _ := env.LoginAs("anggota")
	testutil.AssertProblem(t, other.PATCH("/dispositions/"+d1.Data.ID, map[string]any{"status": "dibaca"}), 403, "FORBIDDEN")

	rd := rcpt.PATCH("/dispositions/"+d1.Data.ID, map[string]any{"status": "dibaca", "note": "Siap"})
	require.Equal(t, 200, rd.Code, rd.Body.String())
	var up dispBody
	rd.JSON(t, &up)
	require.Equal(t, "dibaca", up.Data.Status)
	require.Equal(t, "Siap", *up.Data.Note)
	require.Equal(t, 200, rcpt.PATCH("/dispositions/"+d1.Data.ID, map[string]any{"status": "selesai"}).Code)

	// belum semua selesai -> status surat tetap
	sek.GET("/letters-in/"+id).JSON(t, &l)
	require.Equal(t, "didisposisi", l.Data.Status)
	// pembuat diberi tahu
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM notifications WHERE user_id=$1 AND title='Disposisi selesai'`, sekU.ID).Scan(&n))
	require.Equal(t, 1, n)

	// pemegang dispose boleh mengubah disposisi orang lain; semua selesai -> surat selesai
	require.Equal(t, 200, sek.PATCH("/dispositions/"+d2.Data.ID, map[string]any{"status": "selesai"}).Code)
	sek.GET("/letters-in/"+id).JSON(t, &l)
	require.Equal(t, "selesai", l.Data.Status)

	testutil.AssertProblem(t, rcpt.PATCH("/dispositions/00000000-0000-0000-0000-000000000009", map[string]any{"status": "dibaca"}), 404, "NOT_FOUND")
}

func TestAttachments(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	bend, _ := env.LoginAs("bendahara")
	id := createLetter(t, sek, "Lampiran").Data.ID
	path := "/letters-in/" + id + "/attachments"

	// mime palsu ditolak (isi HTML, header mengaku PDF)
	testutil.AssertProblem(t, sek.Multipart("POST", path, nil, "a.pdf", "application/pdf", []byte("<html><script>alert(1)</script></html>")), 415, "UNSUPPORTED_MEDIA")
	testutil.AssertProblem(t, bend.Multipart("POST", path, nil, "a.pdf", "application/pdf", pdf()), 403, "FORBIDDEN")

	var first letterBody
	r := sek.Multipart("POST", path, nil, "surat.pdf", "application/pdf", pdf())
	require.Equal(t, 201, r.Code, r.Body.String())
	r.JSON(t, &first)
	require.Len(t, first.Data.Attachments, 1)
	url, _ := first.Data.Attachments[0]["url"].(string)
	require.Contains(t, url, "/api/v1/files/")
	require.Equal(t, 200, sek.GET(url[len("/api/v1"):]).Code)
	require.Equal(t, 200, bend.GET(url[len("/api/v1"):]).Code) // letters_in:read

	for i := 2; i <= 10; i++ {
		require.Equal(t, 201, sek.Multipart("POST", path, nil, fmt.Sprintf("s%d.pdf", i), "application/pdf", pdf()).Code)
	}
	testutil.AssertProblem(t, sek.Multipart("POST", path, nil, "s11.pdf", "application/pdf", pdf()), 422, "VALIDATION_ERROR")

	// hapus lampiran
	fid := first.Data.Attachments[0]["id"].(string)
	require.Equal(t, 204, sek.DELETE(path+"/"+fid).Code)
	testutil.AssertProblem(t, sek.DELETE(path+"/"+fid), 404, "NOT_FOUND")
	var after letterBody
	sek.GET("/letters-in/"+id).JSON(t, &after)
	require.Len(t, after.Data.Attachments, 9)

	// berkas lampiran org lain tidak dapat dilepas lewat surat ini
	orgB := env.CreateOrg("org-b")
	_, fb := insertOrgBLetter(t, env, orgB)
	testutil.AssertProblem(t, sek.DELETE(path+"/"+fb), 404, "NOT_FOUND")
}

// insertOrgBLetter menyisipkan surat + lampiran milik org lain langsung lewat DB (login hanya untuk org default).
func insertOrgBLetter(t *testing.T, env *testutil.Env, orgB uuid.UUID) (letterID, fileID string) {
	t.Helper()
	ctx := context.Background()
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO letters_in (org_id, agenda_no, sender, subject, letter_date, received_date)
		VALUES ($1,'SM-2026-0001','B','Surat org B','2026-03-01','2026-03-02') RETURNING id::text`, orgB).Scan(&letterID))
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO files (org_id, storage_key, original_name, mime_type, size_bytes, sha256, purpose)
		VALUES ($1,'k/b','b.pdf','application/pdf',10,'x','letter_attachment') RETURNING id::text`, orgB).Scan(&fileID))
	_, err := env.Pool.Exec(ctx, `INSERT INTO letter_in_attachments (letter_in_id, file_id, org_id) VALUES ($1,$2,$3)`, letterID, fileID, orgB)
	require.NoError(t, err)
	return letterID, fileID
}

func TestOrgIsolation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sa, saU := env.LoginAs("super_admin")
	orgB := env.CreateOrg("org-b")
	idB, _ := insertOrgBLetter(t, env, orgB)

	testutil.AssertProblem(t, sa.GET("/letters-in/"+idB), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sa.PATCH("/letters-in/"+idB, map[string]any{"subject": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sa.DELETE("/letters-in/"+idB), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sa.PATCH("/letters-in/"+idB+"/status", map[string]any{"status": "diproses"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sa.Multipart("POST", "/letters-in/"+idB+"/attachments", nil, "a.pdf", "application/pdf", pdf()), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sa.GET("/letters-in/"+idB+"/dispositions"), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sa.POST("/letters-in/"+idB+"/dispositions", map[string]any{"to_user_id": saU.ID, "instruction": "x", "priority": "biasa"}), 404, "NOT_FOUND")

	var list struct{ Data []any }
	r := sa.GET("/letters-in")
	require.Equal(t, 200, r.Code)
	r.JSON(t, &list)
	require.Empty(t, list.Data)
	// nomor agenda per org dimulai dari 1 walau org B sudah punya SM-2026-0001
	require.Equal(t, "SM-2026-0001", createLetter(t, sa, "Org A").Data.AgendaNo)
}
