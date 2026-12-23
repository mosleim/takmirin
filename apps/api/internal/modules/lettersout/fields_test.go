package lettersout_test

import (
	"context"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/modules/lettersout/api"
	"github.com/takmirin/api/internal/platform/testutil"
)

type templateResp struct{ Data api.LetterTemplate }

type problemResp struct {
	Errors []struct{ Field, Message string }
}

func field(key, typ string, required bool) map[string]any {
	return map[string]any{"key": key, "label": "Label " + key, "type": typ, "required": required}
}

func createTemplate(t *testing.T, c *testutil.Client, body string, fields ...map[string]any) api.LetterTemplate {
	req := map[string]any{"name": "Isian", "code": "UM", "body_html": body}
	if fields != nil {
		req["fields"] = fields
	}
	r := c.POST("/letter-templates", req)
	require.Equal(t, 201, r.Code, r.Body.String())
	var out templateResp
	r.JSON(t, &out)
	return out.Data
}

func patchLetter(t *testing.T, c *testutil.Client, l api.LetterOut, body map[string]any) api.LetterOut {
	r := c.PATCH("/letters-out/"+l.Id.String(), body)
	require.Equal(t, 200, r.Code, r.Body.String())
	var out letterResp
	r.JSON(t, &out)
	return out.Data
}

func problemFields(t *testing.T, r *testutil.Response) map[string]string {
	testutil.AssertProblem(t, r, 422, "VALIDATION_ERROR")
	var p problemResp
	r.JSON(t, &p)
	out := map[string]string{}
	for _, e := range p.Errors {
		out[e.Field] = e.Message
	}
	return out
}

func keys(fs []api.LetterField) []string {
	out := []string{}
	for _, f := range fs {
		out = append(out, f.Key)
	}
	return out
}

func fromTemplate(tpl api.LetterTemplate, signers []string, values map[string]any) map[string]any {
	b := letterBody("UM", "2026-12-18", signers)
	b["template_id"] = tpl.Id.String()
	b["body_html"] = ""
	if values != nil {
		b["field_values"] = values
	}
	return b
}

func TestTemplateFields(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")

	// selalu ada, walau kosong
	plain := createTemplate(t, sec.c, "<p>x</p>")
	require.NotNil(t, plain.Fields)
	require.Empty(t, plain.Fields)

	tpl := createTemplate(t, sec.c, "<p>{{isian.acara}}</p>", field("acara", "text", true), field("hari", "date", false))
	require.Equal(t, []string{"acara", "hari"}, keys(tpl.Fields))
	require.Equal(t, api.LetterField{Key: "acara", Label: "Label acara", Type: "text", Required: true}, tpl.Fields[0])

	post := func(body string, fields ...map[string]any) *testutil.Response {
		return sec.c.POST("/letter-templates", map[string]any{"name": "T", "code": "UM", "body_html": body, "fields": fields})
	}
	r := post("<p>{{isian.lain}}</p>", field("acara", "text", true))
	require.Contains(t, problemFields(t, r)["body_html"], "Placeholder tidak dikenal")
	require.Contains(t, problemFields(t, post("<p>x</p>", field("a", "text", true), field("a", "date", false))), "fields")
	for _, bad := range []map[string]any{field("Huruf", "text", true), field(strings.Repeat("a", 41), "text", true), field("a", "angka", true),
		{"key": "a", "label": "", "type": "text", "required": true}, {"key": "a", "label": "   ", "type": "text", "required": true},
		{"key": "a", "label": strings.Repeat("l", 81), "type": "text", "required": true}} {
		testutil.AssertProblem(t, post("<p>x</p>", bad), 422, "VALIDATION_ERROR")
	}
	many := make([]map[string]any, 21)
	for i := range many {
		many[i] = field("k"+strings.Repeat("x", i), "text", false)
	}
	testutil.AssertProblem(t, post("<p>x</p>", many...), 422, "VALIDATION_ERROR")

	// ubah: isi dan definisi diperiksa bersama
	path := "/letter-templates/" + tpl.Id.String()
	require.Contains(t, problemFields(t, sec.c.PATCH(path, map[string]any{"fields": []any{}})), "body_html")
	require.Contains(t, problemFields(t, sec.c.PATCH(path, map[string]any{"body_html": "<p>{{isian.lain}}</p>"})), "body_html")
	r = sec.c.PATCH(path, map[string]any{"name": "Ganti"})
	require.Equal(t, 200, r.Code, r.Body.String())
	var out templateResp
	r.JSON(t, &out)
	require.Equal(t, []string{"acara", "hari"}, keys(out.Data.Fields))
	r = sec.c.PATCH(path, map[string]any{"body_html": "<p>{{isian.lain}}</p>", "fields": []any{field("lain", "time", false)}})
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &out)
	require.Equal(t, []string{"lain"}, keys(out.Data.Fields))
}

func TestLetterFieldValues(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")
	ketua := login(env, "ketua")
	tpl := createTemplate(t, sec.c, "<p>{{isian.acara}} {{isian.hari}} {{isian.jam}}</p>",
		field("acara", "text", true), field("hari", "date", true), field("jam", "time", false))

	// surat tanpa templat: tidak ada isian
	free := create(t, sec.c, letterBody("UM", "2026-12-18", ids(ketua)))
	require.NotNil(t, free.Fields)
	require.NotNil(t, free.FieldValues)
	require.Empty(t, free.Fields)
	bad := letterBody("UM", "2026-12-18", ids(ketua))
	bad["body_html"] = "<p>{{isian.acara}}</p>"
	require.Contains(t, problemFields(t, sec.c.POST("/letters-out", bad)), "body_html")

	// jenis salah -> 422 di field_values.<key>
	for key, v := range map[string]string{"hari": "25-12-2026", "jam": "19.30"} {
		r := sec.c.POST("/letters-out", fromTemplate(tpl, ids(ketua), map[string]any{key: v}))
		require.Contains(t, problemFields(t, r), "field_values."+key)
	}
	require.Contains(t, problemFields(t, sec.c.POST("/letters-out", fromTemplate(tpl, ids(ketua), map[string]any{"hari": "2026-02-30"}))), "field_values.hari")
	require.Contains(t, problemFields(t, sec.c.POST("/letters-out", fromTemplate(tpl, ids(ketua), map[string]any{"jam": "24:00"}))), "field_values.jam")
	testutil.AssertProblem(t, sec.c.POST("/letters-out", fromTemplate(tpl, ids(ketua), map[string]any{"acara": strings.Repeat("a", 2001)})), 422, "VALIDATION_ERROR")

	// definisi disalin; kunci tak dikenal dibuang; draf boleh belum lengkap
	l := create(t, sec.c, fromTemplate(tpl, ids(ketua), map[string]any{"acara": "", "liar": "x"}))
	require.Equal(t, []string{"acara", "hari", "jam"}, keys(l.Fields))
	require.Equal(t, map[string]string{"acara": ""}, l.FieldValues)
	require.Equal(t, 200, sec.c.GET("/letters-out/"+l.Id.String()+"/preview").Code)

	// submit: isian wajib kosong ditolak
	errs := problemFields(t, sec.c.POST("/letters-out/"+l.Id.String()+"/submit", nil))
	require.Equal(t, map[string]string{"field_values.acara": "Label acara wajib diisi", "field_values.hari": "Label hari wajib diisi"}, errs)

	require.Contains(t, problemFields(t, sec.c.PATCH("/letters-out/"+l.Id.String(), map[string]any{"field_values": map[string]any{"jam": "7:00"}})), "field_values.jam")
	l = patchLetter(t, sec.c, l, map[string]any{"field_values": map[string]any{"acara": "Rapat", "hari": "2026-12-25", "liar": "x"}})
	require.Equal(t, map[string]string{"acara": "Rapat", "hari": "2026-12-25"}, l.FieldValues)
	// PATCH tanpa field_values tidak mengubah nilai
	l = patchLetter(t, sec.c, l, map[string]any{"subject": "Baru"})
	require.Equal(t, map[string]string{"acara": "Rapat", "hari": "2026-12-25"}, l.FieldValues)

	// perubahan templat tidak mengubah surat; isi yang merujuk kunci baru menambahkan definisinya
	r := sec.c.PATCH("/letter-templates/"+tpl.Id.String(), map[string]any{"body_html": "<p>x</p>", "fields": []any{field("acara", "long_text", false), field("tempat", "text", false)}})
	require.Equal(t, 200, r.Code, r.Body.String())
	same := patchLetter(t, sec.c, l, map[string]any{"template_id": tpl.Id.String()})
	require.Equal(t, l.Fields, same.Fields)
	require.Contains(t, problemFields(t, sec.c.PATCH("/letters-out/"+l.Id.String(), map[string]any{"body_html": "<p>{{isian.entah}}</p>"})), "body_html")
	l = patchLetter(t, sec.c, l, map[string]any{"body_html": "<p>{{isian.acara}} {{isian.tempat}}</p>", "field_values": map[string]any{"acara": "Rapat", "hari": "2026-12-25", "tempat": "Aula"}})
	require.Equal(t, []string{"acara", "hari", "jam", "tempat"}, keys(l.Fields))
	require.Equal(t, api.LetterFieldType("text"), l.Fields[0].Type)
	require.Equal(t, "Aula", l.FieldValues["tempat"])

	// ganti templat: definisi baru disalin, nilai berkunci sama dipertahankan
	other := createTemplate(t, sec.c, "<p>{{isian.acara}} {{isian.pukul}}</p>", field("acara", "text", true), field("pukul", "time", false))
	require.Contains(t, problemFields(t, sec.c.PATCH("/letters-out/"+l.Id.String(), map[string]any{"template_id": other.Id.String()})), "body_html")
	l = patchLetter(t, sec.c, l, map[string]any{"template_id": other.Id.String(), "body_html": other.BodyHtml})
	require.Equal(t, []string{"acara", "pukul"}, keys(l.Fields))
	require.Equal(t, map[string]string{"acara": "Rapat"}, l.FieldValues)

	// nilai lama yang tidak cocok dengan jenis baru dibuang
	third := createTemplate(t, sec.c, "<p>{{isian.acara}}</p>", field("acara", "date", false))
	l = patchLetter(t, sec.c, l, map[string]any{"template_id": third.Id.String(), "body_html": third.BodyHtml})
	require.Empty(t, l.FieldValues)

	// audit tercatat untuk perubahan isian
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`SELECT count(*) FROM audit_logs WHERE entity_type='letter_out' AND entity_id=$1 AND changes->'fields' ? 'field_values'`, l.Id).Scan(&n))
	require.Equal(t, 4, n) // dua PATCH nilai + dua ganti templat; yang ditolak tidak tercatat
}

// Review Focus 3: templat dihapus setelah surat dibuat -> draf tetap bisa disimpan, diajukan, disetujui.
func TestDeletedTemplateLetterStillWorks(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sec := login(env, "sekretaris")
	ketua := login(env, "ketua")
	tpl := createTemplate(t, sec.c, "<p>{{nomor}} {{isian.acara}}</p>", field("acara", "text", true))
	l := create(t, sec.c, fromTemplate(tpl, ids(ketua), map[string]any{"acara": "<script>{{nomor}}</script>"}))
	require.Equal(t, 204, sec.c.DELETE("/letter-templates/"+tpl.Id.String()).Code)

	// form mengirim template_id di setiap simpan
	l = patchLetter(t, sec.c, l, map[string]any{"template_id": tpl.Id.String(), "body_html": l.BodyHtml, "field_values": map[string]any{"acara": "Rapat"}})
	require.Equal(t, []string{"acara"}, keys(l.Fields))
	require.Contains(t, problemFields(t, sec.c.PATCH("/letters-out/"+l.Id.String(), map[string]any{"body_html": "<p>{{isian.lain}}</p>"})), "body_html")
	// surat baru tidak boleh memakai templat terhapus
	require.Contains(t, problemFields(t, sec.c.POST("/letters-out", fromTemplate(tpl, ids(ketua), nil))), "template_id")

	submit(t, sec.c, l.Id)
	a := approved(t, sec.c, l.Id)
	require.Equal(t, api.LetterOutStatus("signing"), a.Status)
	require.Equal(t, "Rapat", a.FieldValues["acara"])
}
