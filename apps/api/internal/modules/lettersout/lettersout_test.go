package lettersout_test

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"sort"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/modules/lettersout"
	"github.com/takmirin/api/internal/modules/lettersout/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/pdf"
	"github.com/takmirin/api/internal/platform/testutil"
)

type letterResp struct{ Data api.LetterOut }

type actor struct {
	c *testutil.Client
	u testutil.User
}

func login(env *testutil.Env, role string) actor {
	c, u := env.LoginAs(role)
	return actor{c, u}
}

func sigPNG(t *testing.T) []byte {
	img := image.NewNRGBA(image.Rect(0, 0, 800, 100))
	for x := 0; x < 800; x += 7 {
		img.Set(x, 50, color.NRGBA{0, 0, 0, 255})
	}
	var buf bytes.Buffer
	require.NoError(t, png.Encode(&buf, img))
	return buf.Bytes()
}

func (a actor) uploadSignature(t *testing.T) {
	r := a.c.Multipart("PUT", "/users/me/signature", nil, "ttd.png", "image/png", sigPNG(t))
	require.Equal(t, 200, r.Code, r.Body.String())
}

func ids(us ...actor) []string {
	out := make([]string, len(us))
	for i, u := range us {
		out[i] = u.u.ID.String()
	}
	return out
}

func letterBody(code, date string, signers []string) map[string]any {
	return map[string]any{"code": code, "recipient": "Bapak Fulan", "subject": "Undangan rapat " + code, "body_html": "<p>Dengan hormat, nomor {{nomor}}.</p>",
		"letter_date": date, "signer_ids": signers}
}

func create(t *testing.T, c *testutil.Client, body map[string]any) api.LetterOut {
	r := c.POST("/letters-out", body)
	require.Equal(t, 201, r.Code, r.Body.String())
	var l letterResp
	r.JSON(t, &l)
	return l.Data
}

func submit(t *testing.T, c *testutil.Client, id uuid.UUID) {
	r := c.POST("/letters-out/"+id.String()+"/submit", nil)
	require.Equal(t, 200, r.Code, r.Body.String())
}

func toReview(t *testing.T, c *testutil.Client, body map[string]any) api.LetterOut {
	l := create(t, c, body)
	submit(t, c, l.Id)
	return l
}

func approve(c *testutil.Client, id uuid.UUID) *testutil.Response {
	return c.POST("/letters-out/"+id.String()+"/approve", nil)
}

func get(t *testing.T, c *testutil.Client, id uuid.UUID) api.LetterOut {
	r := c.GET("/letters-out/" + id.String())
	require.Equal(t, 200, r.Code, r.Body.String())
	var l letterResp
	r.JSON(t, &l)
	return l.Data
}

func approved(t *testing.T, c *testutil.Client, id uuid.UUID) api.LetterOut {
	r := approve(c, id)
	require.Equal(t, 200, r.Code, r.Body.String())
	var l letterResp
	r.JSON(t, &l)
	return l.Data
}

func counter(t *testing.T, env *testutil.Env, scope, period string) int {
	var v int
	err := env.Pool.QueryRow(context.Background(), `SELECT coalesce(max(last_value),0) FROM letter_number_counters WHERE org_id=$1 AND scope_key=$2 AND period_key=$3`,
		env.OrgID, scope, period).Scan(&v)
	require.NoError(t, err)
	return v
}

func setSetting(t *testing.T, env *testutil.Env, col, val string) {
	_, err := env.Pool.Exec(context.Background(), fmt.Sprintf(`UPDATE organization_settings SET %s = $1 WHERE org_id = $2`, col), val, env.OrgID)
	require.NoError(t, err)
}

func setShort(t *testing.T, env *testutil.Env, short string) {
	_, err := env.Pool.Exec(context.Background(), `UPDATE organizations SET short_name = $1 WHERE id = $2`, short, env.OrgID)
	require.NoError(t, err)
}

// Kriteria 1a: 50 surat review di-approve paralel -> nomor unik kontigu 1..50.
func TestApproveConcurrent50(t *testing.T) {
	env := testutil.NewTestEnv(t)
	setShort(t, env, "AHK")
	sec := login(env, "sekretaris")
	signer := login(env, "ketua")
	const n = 50
	letterIDs := make([]uuid.UUID, n)
	for i := range letterIDs {
		letterIDs[i] = toReview(t, sec.c, letterBody("UM", "2026-12-18", ids(signer))).Id
	}
	// Dipanggil lewat service (bukan HTTP): 50 render Chromium yang diserialkan kunci counter melebihi
	// timeout request 30 dtk di router, sedangkan yang diuji di sini adalah atomisitas transaksi.
	svc := lettersout.NewService(env.Deps)
	claims := pauth.Claims{UserID: sec.u.ID, OrgID: env.OrgID, Role: "sekretaris"}
	ctx := pauth.WithClaims(context.Background(), claims)
	var wg sync.WaitGroup
	errs := make([]error, n)
	for i, id := range letterIDs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, errs[i] = svc.Approve(ctx, claims, id)
		}()
	}
	wg.Wait()
	for i, err := range errs {
		require.NoError(t, err, "surat %d", i)
	}
	seqs := make([]int, 0, n)
	texts := map[string]bool{}
	for _, id := range letterIDs {
		l := get(t, sec.c, id)
		require.Equal(t, api.LetterOutStatus("signing"), l.Status)
		require.NotNil(t, l.NumberSeq)
		require.NotNil(t, l.DocumentId)
		seqs = append(seqs, *l.NumberSeq)
		texts[*l.NumberText] = true
		require.Equal(t, fmt.Sprintf("%03d/UM/AHK/XII/2026", *l.NumberSeq), *l.NumberText)
	}
	sort.Ints(seqs)
	for i, v := range seqs {
		require.Equal(t, i+1, v)
	}
	require.Len(t, texts, n)
	require.Equal(t, n, counter(t, env, "letters_out", "2026"))
}

// Kriteria 1b: render gagal -> status tetap review, counter tidak berubah, approve berikutnya memakai nomor yang sama.
func TestApproveFailureRollsBack(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")
	signer := login(env, "ketua")
	l := toReview(t, sec.c, letterBody("UM", "2026-03-10", ids(signer)))

	good := env.Deps.PDF
	env.Deps.PDF = pdf.New("/nonexistent/chromium")
	r := approve(sec.c, l.Id)
	require.Equal(t, 500, r.Code, r.Body.String())
	env.Deps.PDF = good

	after := get(t, sec.c, l.Id)
	require.Equal(t, api.LetterOutStatus("review"), after.Status)
	require.Nil(t, after.NumberText)
	require.Nil(t, after.DocumentId)
	require.Equal(t, 0, counter(t, env, "letters_out", "2026"))
	var docs, filesN int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM documents`).Scan(&docs))
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM files WHERE purpose='letter_pdf'`).Scan(&filesN))
	require.Zero(t, docs)
	require.Zero(t, filesN)

	ok := approved(t, sec.c, l.Id)
	require.Equal(t, 1, *ok.NumberSeq)
	require.Equal(t, 1, counter(t, env, "letters_out", "2026"))
}

// Kriteria 1c: reset periode, per_code, format berubah tidak mengubah nomor lama, nomor unik.
func TestNumberingScopesAndPeriods(t *testing.T) {
	env := testutil.NewTestEnv(t)
	setShort(t, env, "AHK")
	sec := login(env, "sekretaris")
	signer := login(env, "ketua")
	num := func(code, date string) *api.LetterOut {
		l := toReview(t, sec.c, letterBody(code, date, ids(signer)))
		a := approved(t, sec.c, l.Id)
		return &a
	}

	// yearly (default), global: tahun baru -> reset
	a := num("UM", "2026-12-18")
	require.Equal(t, "001/UM/AHK/XII/2026", *a.NumberText)
	require.Equal(t, "002/SK/AHK/XII/2026", *num("SK", "2026-12-19").NumberText)
	require.Equal(t, "001/UM/AHK/I/2027", *num("UM", "2027-01-05").NumberText)

	// ubah format tidak mengubah nomor lama
	setSetting(t, env, "letter_number_format", "{NOMOR:4}-{KODE}/{TAHUN}")
	require.Equal(t, "001/UM/AHK/XII/2026", *get(t, sec.c, a.Id).NumberText)
	require.Equal(t, "0003-UM/2026", *num("UM", "2026-06-01").NumberText)

	// per_code: counter terpisah per kode
	setSetting(t, env, "letter_number_scope", "per_code")
	require.Equal(t, "0001-SK/2028", *num("SK", "2028-02-01").NumberText)
	require.Equal(t, "0001-UM/2028", *num("UM", "2028-02-02").NumberText)
	require.Equal(t, "0002-SK/2028", *num("SK", "2028-02-03").NumberText)

	// monthly (format memuat {BULAN} agar teks nomor tetap unik)
	setSetting(t, env, "letter_number_format", "{NOMOR:4}-{KODE}/{BULAN}/{TAHUN}")
	setSetting(t, env, "letter_number_reset", "monthly")
	require.Equal(t, "0001-SK/1/2029", *num("SK", "2029-01-10").NumberText)
	require.Equal(t, "0002-SK/1/2029", *num("SK", "2029-01-11").NumberText)
	require.Equal(t, "0001-SK/2/2029", *num("SK", "2029-02-10").NumberText)

	// never
	setSetting(t, env, "letter_number_reset", "never")
	require.Equal(t, "0001-UM/6/2030", *num("UM", "2030-06-01").NumberText)
	require.Equal(t, "0002-UM/1/2031", *num("UM", "2031-01-01").NumberText)
}

// Kriteria 1d: format tanpa {NOMOR} ditolak di pengaturan; bentrok teks nomor ditolak 409 tanpa menaikkan counter.
func TestFormatWithoutNomorRejectedAndUniqueText(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin := login(env, "super_admin")
	testutil.AssertProblem(t, admin.c.PATCH("/organization/settings", map[string]any{"letter_number_format": "{KODE}/{TAHUN}"}), 422, "VALIDATION_ERROR")

	sec := login(env, "sekretaris")
	signer := login(env, "ketua")
	setSetting(t, env, "letter_number_format", "{KODE}-{NOMOR}-{TAHUN}") // wajib {NOMOR}; unik per nomor
	a := toReview(t, sec.c, letterBody("UM", "2026-05-01", ids(signer)))
	approved(t, sec.c, a.Id)
	// paksa teks nomor sama dengan nomor berikutnya -> unique(org_id, number_text) menolak, counter rollback
	b := toReview(t, sec.c, letterBody("UM", "2026-05-02", ids(signer)))
	_, err := env.Pool.Exec(context.Background(), `UPDATE letters_out SET number_text = 'UM-2-2026' WHERE id = $1`, a.Id)
	require.NoError(t, err)
	testutil.AssertProblem(t, approve(sec.c, b.Id), 409, "CONFLICT")
	require.Equal(t, 1, counter(t, env, "letters_out", "2026"))
	require.Equal(t, api.LetterOutStatus("review"), get(t, sec.c, b.Id).Status)
}

type docResp struct {
	Data struct {
		Status       string  `json:"status"`
		SignedFileID *string `json:"signed_file_id"`
	}
}

func signDoc(t *testing.T, a actor, docID uuid.UUID) {
	r := a.c.POST("/documents/"+docID.String()+"/sign", nil)
	require.Equal(t, 200, r.Code, r.Body.String())
}

// Kriteria 2: alur penuh, reject, void, edit non-draft, sanitasi, unduh, notifikasi.
func TestFullFlow(t *testing.T) {
	env := testutil.NewTestEnv(t)
	setShort(t, env, "AHK")
	sec := login(env, "sekretaris")
	ketua := login(env, "ketua")
	bend := login(env, "bendahara")
	ketua.uploadSignature(t)
	bend.uploadSignature(t)

	// templat: placeholder tak dikenal -> 422; HTML disanitasi
	testutil.AssertProblem(t, sec.c.POST("/letter-templates", map[string]any{"name": "T", "code": "UM", "body_html": "<p>{{foo}}</p>"}), 422, "VALIDATION_ERROR")
	r := sec.c.POST("/letter-templates", map[string]any{"name": "Undangan", "code": "UM", "subject_default": "Undangan",
		"body_html": "<p>Kepada {{penerima}} {{perihal}} {{nomor}} {{tanggal}} {{org}} {{alamat_org}}</p><script>alert(1)</script>"})
	require.Equal(t, 201, r.Code, r.Body.String())
	var tpl struct{ Data api.LetterTemplate }
	r.JSON(t, &tpl)
	require.NotContains(t, tpl.Data.BodyHtml, "script")
	testutil.AssertProblem(t, sec.c.PATCH("/letter-templates/"+tpl.Data.Id.String(), map[string]any{"body_html": "{{x}}"}), 422, "VALIDATION_ERROR")
	require.Equal(t, 200, sec.c.PATCH("/letter-templates/"+tpl.Data.Id.String(), map[string]any{"name": "Undangan 2"}).Code)
	require.Equal(t, 200, sec.c.GET("/letter-templates/"+tpl.Data.Id.String()).Code)
	var tl struct{ Data []api.LetterTemplate }
	sec.c.GET("/letter-templates?q=undangan").JSON(t, &tl)
	require.Len(t, tl.Data, 1)

	// draf dari templat (body kosong -> salin), HTML berbahaya disanitasi di server
	body := letterBody("UM", "2026-12-18", ids(ketua, bend))
	body["template_id"] = tpl.Data.Id.String()
	body["body_html"] = ""
	l := create(t, sec.c, body)
	require.Contains(t, l.BodyHtml, "{{nomor}}")
	require.NotContains(t, l.BodyHtml, "script")
	r = sec.c.PATCH("/letters-out/"+l.Id.String(), map[string]any{"body_html": `<p onclick="x()">Halo<img src=x onerror=alert(1)><script>alert(1)</script></p>`})
	require.Equal(t, 200, r.Code, r.Body.String())
	var up letterResp
	r.JSON(t, &up)
	require.Equal(t, "<p>Halo</p>", up.Data.BodyHtml)

	// validasi: signer bukan penanda tangan (anggota) / duplikat / >6 / kode salah
	ang := login(env, "anggota")
	testutil.AssertProblem(t, sec.c.PATCH("/letters-out/"+l.Id.String(), map[string]any{"signer_ids": ids(ang)}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, sec.c.PATCH("/letters-out/"+l.Id.String(), map[string]any{"signer_ids": ids(ketua, ketua)}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, sec.c.PATCH("/letters-out/"+l.Id.String(), map[string]any{"code": "um"}), 422, "VALIDATION_ERROR")
	// kelengkapan: tanpa penandatangan tidak bisa diajukan
	empty := create(t, sec.c, map[string]any{"code": "UM", "recipient": "R", "subject": "S", "body_html": "<p>x</p>", "letter_date": "2026-12-18"})
	testutil.AssertProblem(t, sec.c.POST("/letters-out/"+empty.Id.String()+"/submit", nil), 422, "VALIDATION_ERROR")
	require.Equal(t, 204, sec.c.DELETE("/letters-out/"+empty.Id.String()).Code)
	testutil.AssertProblem(t, sec.c.GET("/letters-out/"+empty.Id.String()), 404, "NOT_FOUND")

	// preview (draft) boleh; unduh PDF resmi 409; counter tidak naik
	r = sec.c.GET("/letters-out/" + l.Id.String() + "/preview")
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Equal(t, "application/pdf", r.Header().Get("Content-Type"))
	testutil.AssertProblem(t, sec.c.GET("/letters-out/"+l.Id.String()+"/pdf"), 409, "INVALID_STATE")
	require.Equal(t, 0, counter(t, env, "letters_out", "2026"))

	// submit -> review: edit/hapus 409; approve butuh review
	testutil.AssertProblem(t, approve(sec.c, l.Id), 409, "INVALID_STATE")
	submit(t, sec.c, l.Id)
	testutil.AssertProblem(t, sec.c.PATCH("/letters-out/"+l.Id.String(), map[string]any{"subject": "baru"}), 409, "INVALID_STATE")
	testutil.AssertProblem(t, sec.c.DELETE("/letters-out/"+l.Id.String()), 409, "INVALID_STATE")
	testutil.AssertProblem(t, sec.c.POST("/letters-out/"+l.Id.String()+"/submit", nil), 409, "INVALID_STATE")
	testutil.AssertProblem(t, sec.c.GET("/letters-out/"+l.Id.String()+"/pdf"), 409, "INVALID_STATE")

	// reject: catatan wajib; kembali ke draft; pembuat dinotifikasi
	testutil.AssertProblem(t, sec.c.POST("/letters-out/"+l.Id.String()+"/reject", map[string]any{"note": "   "}), 422, "VALIDATION_ERROR")
	r = sec.c.POST("/letters-out/"+l.Id.String()+"/reject", map[string]any{"note": "Perbaiki isi"})
	require.Equal(t, 200, r.Code, r.Body.String())
	rej := get(t, sec.c, l.Id)
	require.Equal(t, api.LetterOutStatus("draft"), rej.Status)
	require.Equal(t, "Perbaiki isi", *rej.ReviewNote)
	var nn int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM notifications WHERE user_id=$1 AND type='letter_out_rejected'`, sec.u.ID).Scan(&nn))
	require.Equal(t, 1, nn)

	// ajukan ulang dan setujui
	submit(t, sec.c, l.Id)
	a := approved(t, sec.c, l.Id)
	require.Equal(t, api.LetterOutStatus("signing"), a.Status)
	require.Equal(t, "001/UM/AHK/XII/2026", *a.NumberText)
	require.NotNil(t, a.DocumentId)
	var dr docResp
	r = ketua.c.GET("/documents/" + a.DocumentId.String())
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &dr)
	require.Equal(t, "signing", dr.Data.Status)
	var nSign int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM notifications WHERE user_id=$1 AND type='document_sign_request'`, ketua.u.ID).Scan(&nSign))
	require.Equal(t, 1, nSign)

	// unduh saat signing = PDF bernomor tanpa TTD
	r = sec.c.GET("/letters-out/" + l.Id.String() + "/pdf")
	require.Equal(t, 200, r.Code, r.Body.String())
	orig := r.Body.Bytes()
	origPages, err := pdf.PageCount(orig)
	require.NoError(t, err)

	// void oleh sekretaris 403 (x-permission letters_out:void)
	testutil.AssertProblem(t, sec.c.POST("/letters-out/"+l.Id.String()+"/void", map[string]any{"reason": "x"}), 403, "FORBIDDEN")

	// TTD berjenjang -> published otomatis
	signDoc(t, ketua, *a.DocumentId)
	require.Equal(t, api.LetterOutStatus("signing"), get(t, sec.c, l.Id).Status)
	signDoc(t, bend, *a.DocumentId)
	pub := get(t, sec.c, l.Id)
	require.Equal(t, api.LetterOutStatus("published"), pub.Status)
	require.NotNil(t, pub.PublishedAt)
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM notifications WHERE user_id=$1 AND type='letter_out_published'`, sec.u.ID).Scan(&nn))
	require.Equal(t, 1, nn)

	// PDF final = asli + lembar pengesahan
	r = sec.c.GET("/letters-out/" + l.Id.String() + "/pdf")
	require.Equal(t, 200, r.Code, r.Body.String())
	pages, err := pdf.PageCount(r.Body.Bytes())
	require.NoError(t, err)
	require.Equal(t, origPages+1, pages)
	// void setelah published -> 409
	testutil.AssertProblem(t, ketua.c.POST("/letters-out/"+l.Id.String()+"/void", map[string]any{"reason": "x"}), 409, "INVALID_STATE")

	// audit: approve + publish tercatat
	var audits int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM audit_logs WHERE entity_type='letter_out' AND entity_id=$1 AND action IN ('approve','publish','reject')`, l.Id).Scan(&audits))
	require.Equal(t, 3, audits)
}

func TestVoidAndDeclinedKeepNumber(t *testing.T) {
	env := testutil.NewTestEnv(t)
	setShort(t, env, "AHK")
	sec := login(env, "sekretaris")
	ketua := login(env, "ketua")
	bend := login(env, "bendahara")
	ketua.uploadSignature(t)
	bend.uploadSignature(t)

	// void oleh ketua
	v := toReview(t, sec.c, letterBody("UM", "2026-12-18", ids(ketua)))
	va := approved(t, sec.c, v.Id)
	testutil.AssertProblem(t, ketua.c.POST("/letters-out/"+v.Id.String()+"/void", map[string]any{"reason": ""}), 422, "VALIDATION_ERROR")
	r := ketua.c.POST("/letters-out/"+v.Id.String()+"/void", map[string]any{"reason": "Salah alamat"})
	require.Equal(t, 200, r.Code, r.Body.String())
	vv := get(t, sec.c, v.Id)
	require.Equal(t, api.LetterOutStatus("void"), vv.Status)
	require.Equal(t, "Salah alamat", *vv.VoidReason)
	require.Equal(t, *va.NumberText, *vv.NumberText)
	require.NotNil(t, vv.VoidedAt)
	var ds string
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT status FROM documents WHERE id=$1`, *va.DocumentId).Scan(&ds))
	require.Equal(t, "declined", ds)
	testutil.AssertProblem(t, ketua.c.POST("/letters-out/"+v.Id.String()+"/void", map[string]any{"reason": "lagi"}), 409, "INVALID_STATE")
	require.Equal(t, 200, sec.c.GET("/letters-out/"+v.Id.String()+"/pdf").Code) // void tetap dapat diunduh (bernomor)

	// penolakan TTD -> void lewat declined hook; nomor tetap, nomor berikutnya tidak memakai ulang
	d := toReview(t, sec.c, letterBody("UM", "2026-12-18", ids(ketua)))
	da := approved(t, sec.c, d.Id)
	require.Equal(t, 2, *da.NumberSeq)
	r = ketua.c.POST("/documents/"+da.DocumentId.String()+"/decline", map[string]any{"reason": "Isi keliru"})
	require.Equal(t, 200, r.Code, r.Body.String())
	dd := get(t, sec.c, d.Id)
	require.Equal(t, api.LetterOutStatus("void"), dd.Status)
	require.Equal(t, "Isi keliru", *dd.VoidReason)
	require.Equal(t, *da.NumberText, *dd.NumberText)
	var nn int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM notifications WHERE user_id=$1 AND type='letter_out_voided'`, sec.u.ID).Scan(&nn))
	require.Equal(t, 1, nn)
	n3 := approved(t, sec.c, toReview(t, sec.c, letterBody("UM", "2026-12-18", ids(ketua))).Id)
	require.Equal(t, 3, *n3.NumberSeq)
}

func TestListFiltersRBACAndIsolation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")
	ketua := login(env, "ketua")
	l1 := create(t, sec.c, letterBody("UM", "2026-01-10", ids(ketua)))
	create(t, sec.c, letterBody("SK", "2026-02-10", ids(ketua)))
	submit(t, sec.c, l1.Id)

	list := func(c *testutil.Client, qs string) []api.LetterOut {
		r := c.GET("/letters-out" + qs)
		require.Equal(t, 200, r.Code, r.Body.String())
		var out struct{ Data []api.LetterOut }
		r.JSON(t, &out)
		return out.Data
	}
	require.Len(t, list(sec.c, ""), 2)
	require.Len(t, list(sec.c, "?status=review"), 1)
	require.Len(t, list(sec.c, "?code=SK"), 1)
	require.Len(t, list(sec.c, "?from=2026-02-01&to=2026-12-31"), 1)
	require.Len(t, list(sec.c, "?q=undangan"), 2)
	require.Equal(t, "SK", list(sec.c, "?sort=-letter_date")[0].Code)
	require.Equal(t, "UM", list(sec.c, "?sort=letter_date")[0].Code)
	testutil.AssertProblem(t, sec.c.GET("/letters-out?sort=subject"), 422, "VALIDATION_ERROR")

	// RBAC: bendahara baca saja; anggota tidak boleh
	bend := login(env, "bendahara")
	require.Len(t, list(bend.c, ""), 2)
	testutil.AssertProblem(t, bend.c.POST("/letters-out", letterBody("UM", "2026-01-10", nil)), 403, "FORBIDDEN")
	testutil.AssertProblem(t, bend.c.POST("/letters-out/"+l1.Id.String()+"/approve", nil), 403, "FORBIDDEN")
	ang := login(env, "anggota")
	testutil.AssertProblem(t, ang.c.GET("/letters-out"), 403, "FORBIDDEN")
	testutil.AssertProblem(t, ang.c.GET("/letter-templates"), 403, "FORBIDDEN")

	// isolasi org: surat & templat org lain tidak terlihat/tersentuh
	orgB := env.CreateOrg("org-b")
	var idB, tplB string
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`INSERT INTO letters_out (org_id, code, recipient, subject, letter_date, status) VALUES ($1,'UM','R','Surat B','2026-01-01','review') RETURNING id::text`, orgB).Scan(&idB))
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`INSERT INTO letter_templates (org_id, name) VALUES ($1,'Templat B') RETURNING id::text`, orgB).Scan(&tplB))
	require.Len(t, list(ketua.c, ""), 2)
	for _, p := range []string{"/letters-out/" + idB, "/letters-out/" + idB + "/preview", "/letters-out/" + idB + "/pdf", "/letter-templates/" + tplB} {
		testutil.AssertProblem(t, ketua.c.GET(p), 404, "NOT_FOUND")
	}
	testutil.AssertProblem(t, ketua.c.POST("/letters-out/"+idB+"/approve", nil), 404, "NOT_FOUND")
	testutil.AssertProblem(t, ketua.c.POST("/letters-out/"+idB+"/reject", map[string]any{"note": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sec.c.PATCH("/letters-out/"+idB, map[string]any{"subject": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sec.c.DELETE("/letters-out/"+idB), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sec.c.PATCH("/letter-templates/"+tplB, map[string]any{"name": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sec.c.DELETE("/letter-templates/"+tplB), 404, "NOT_FOUND")
	bad := letterBody("UM", "2026-01-10", nil)
	bad["template_id"] = tplB
	testutil.AssertProblem(t, sec.c.POST("/letters-out", bad), 422, "VALIDATION_ERROR")
}
