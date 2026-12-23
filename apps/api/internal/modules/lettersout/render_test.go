package lettersout

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/lettersout/api"
	"github.com/takmirin/api/internal/platform/pdf"
	"github.com/takmirin/api/internal/platform/seq"
)

func TestPlaceholders(t *testing.T) {
	require.Empty(t, unknownPlaceholders("<p>{{nomor}} {{ tanggal }} {{perihal}} {{penerima}} {{org}} {{alamat_org}}</p>", nil))
	require.Equal(t, []string{"foo", "bar"}, unknownPlaceholders("{{foo}} {{nomor}} {{bar}} {{foo}}", nil))

	defs := []api.LetterField{{Key: "acara", Label: "Acara", Type: "text"}}
	require.Equal(t, []string{"isian.lain", "isian.", "acara"}, unknownPlaceholders("{{isian.acara}} {{ isian.acara }} {{isian.lain}} {{isian.}} {{acara}}", defs))
	require.True(t, hasNomorPlaceholder("x {{ nomor }} y"))
	require.False(t, hasNomorPlaceholder("tanpa nomor"))

	v := letterValues{Nomor: "001/UM/AHK/XII/2026", Tanggal: "18 Desember 2026", Perihal: "A & B <x>", Penerima: "Bpk", Org: "Org", AlamatOrg: "Jl. 1"}
	got := fillPlaceholders("<p>No {{nomor}} / {{perihal}} / {{tak_dikenal}}</p>", v)
	require.Equal(t, "<p>No 001/UM/AHK/XII/2026 / A &amp; B &lt;x&gt; / {{tak_dikenal}}</p>", got)
}

func TestHeaderBlockCarriesNumber(t *testing.T) {
	h := headerBlock(letterValues{Nomor: "007/UM/AHK/XII/2026", Tanggal: "1 Januari 2026", Perihal: "P", Penerima: "K"})
	require.Contains(t, h, "007/UM/AHK/XII/2026")
	require.Contains(t, h, "1 Januari 2026")
}

// Kriteria 4: contoh nomor default (ORG = short_name).
func TestDefaultNumberExample(t *testing.T) {
	const defaultFormat = "{NOMOR:3}/{KODE}/{ORG}/{BULAN_ROMAWI}/{TAHUN}"
	got, err := seq.FormatNumber(defaultFormat, 1, seq.NumberCtx{Code: "UM", OrgShort: "AHK", Date: time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)})
	require.NoError(t, err)
	require.Equal(t, "001/UM/AHK/XII/2026", got)
	_, err = seq.FormatNumber("{KODE}/{TAHUN}", 1, seq.NumberCtx{})
	require.Error(t, err)
	require.True(t, strings.Contains(err.Error(), "{NOMOR}"))
}

func TestFormatDateID(t *testing.T) {
	require.Equal(t, "5 Maret 2026", formatDateID(time.Date(2026, 3, 5, 0, 0, 0, 0, time.UTC)))
}

var testFields = []api.LetterField{
	{Key: "acara", Label: "Acara", Type: "text"},
	{Key: "uraian", Label: "Uraian", Type: "long_text"},
	{Key: "hari", Label: "Hari", Type: "date"},
	{Key: "jam", Label: "Jam", Type: "time"},
}

func renderFields(t *testing.T, body string, values string, blank string) string {
	t.Helper()
	fields, err := json.Marshal(testFields)
	require.NoError(t, err)
	return (&Service{}).renderHTML(context.Background(), nil, orgRender{loc: time.UTC}, db.LettersOut{
		BodyHtml: body, Fields: fields, FieldValues: []byte(values),
		LetterDate: pgDate(time.Date(2026, 12, 18, 0, 0, 0, 0, time.UTC))}, "007/UM", blank)
}

func TestRenderFields(t *testing.T) {
	const body = "<p>{{nomor}}|{{isian.acara}}|{{isian.uraian}}|{{ isian.hari }}|{{isian.jam}}</p>"
	got := renderFields(t, body, `{"acara":"Rapat & \"Doa\"","uraian":"satu\r\ndua\ntiga","hari":"2026-12-25","jam":"19:30"}`, "")
	require.Contains(t, got, "<p>007/UM|Rapat &amp; &#34;Doa&#34;|satu<br>dua<br>tiga|Jumat, 25 Desember 2026|19.30</p>")

	require.Contains(t, renderFields(t, body, `{"acara":"  "}`, blankPreview), "<p>007/UM|……|……|……|……</p>")
	require.Contains(t, renderFields(t, body, `{}`, ""), "<p>007/UM||||</p>")
}

// Review Focus 2: nilai isian tercetak apa adanya, tidak dieksekusi atau diisi ulang.
func TestRenderFieldValuesAreInert(t *testing.T) {
	got := renderFields(t, "<p>{{nomor}}|{{isian.acara}}|{{isian.uraian}}</p>",
		`{"acara":"<script>alert(1)</script>","uraian":"{{nomor}} {{isian.acara}}\n<b>x</b>"}`, "")
	require.Contains(t, got, "<p>007/UM|&lt;script&gt;alert(1)&lt;/script&gt;|{{nomor}} {{isian.acara}}<br>&lt;b&gt;x&lt;/b&gt;</p>")
	require.NotContains(t, got, "<script>")
}

func renderOfficers(body, blank string, officers ...db.ListActivePeriodOfficersRow) string {
	return (&Service{}).renderHTML(context.Background(), nil, orgRender{loc: time.UTC, officers: officers},
		db.LettersOut{BodyHtml: body, LetterDate: pgDate(time.Date(2026, 12, 18, 0, 0, 0, 0, time.UTC))}, "007/UM", blank)
}

func officer(title, name string) db.ListActivePeriodOfficersRow {
	return db.ListActivePeriodOfficersRow{Title: title, Name: name}
}

func TestRenderOfficerNames(t *testing.T) {
	officers := []db.ListActivePeriodOfficersRow{officer("Ketua", "Fulan"), officer("Ketua", "Fulan Kedua"), officer(" Sekretaris ", "Fulanah")}
	got := renderOfficers("<p>{{nomor}}|{{nama:Ketua}}|{{ nama: kETUA }}|{{nama:sekretaris}}|{{nama:Bendahara}}</p>", "", officers...)
	require.Contains(t, got, "<p>007/UM|Fulan|Fulan|Fulanah|(Bendahara: belum terisi)</p>")
}

// Review Focus 1: jabatan berisi & atau tanda petik tetap cocok setelah HTML di-escape.
func TestRenderOfficerTitleWithEntities(t *testing.T) {
	got := renderOfficers(`<p>{{nomor}}|{{nama:Ketua Dakwah &amp; Pendidikan}}|{{nama:Imam "Rawatib"}}|{{nama:Qari'}}|{{nama:Humas &amp; "Media"}}</p>`, "",
		officer("Ketua Dakwah & Pendidikan", "Fulan"), officer(`Imam "Rawatib"`, "Fulan Imam"), officer("Qari'", "Fulan Qari"))
	require.Contains(t, got, "<p>007/UM|Fulan|Fulan Imam|Fulan Qari|(Humas &amp; &#34;Media&#34;: belum terisi)</p>")
}

// Deretan spasi apa pun (termasuk spasi tak-putus) dianggap satu spasi di kedua sisi.
func TestRenderOfficerTitleWhitespace(t *testing.T) {
	const body = "<p>{{nomor}}|{{nama:Wakil\u00a0Ketua}}|{{nama: Wakil &nbsp; Ketua&nbsp;}}|{{nama:Seksi Dakwah}}|{{nama:Juru \t Bicara}}</p>"
	got := renderOfficers(body, "", officer("Wakil Ketua", "Fulan"), officer("Seksi\u00a0\u00a0 Dakwah\u00a0", "Fulanah"))
	require.Contains(t, got, "<p>007/UM|Fulan|Fulan|Fulanah|(Juru Bicara: belum terisi)</p>")
	require.Equal(t, []string{"Wakil Ketua"}, officerTitles("{{nama:Wakil Ketua}} {{nama:wakil\u00a0 ketua}}"))
}

// Nama pemegang dicetak apa adanya: tidak dieksekusi atau diisi ulang.
func TestRenderOfficerNameIsInert(t *testing.T) {
	got := renderOfficers("<p>{{nomor}}|{{nama:Ketua}}</p>", "", officer("Ketua", "<script>x</script> {{nomor}} & A"))
	require.Contains(t, got, "<p>007/UM|&lt;script&gt;x&lt;/script&gt; {{nomor}} &amp; A</p>")
}

func TestOfficerPlaceholderValidity(t *testing.T) {
	long := strings.Repeat("é", 200) // batas judul jabatan di openapi.yaml
	require.Empty(t, unknownPlaceholders("{{nama:Ketua}} {{ nama: Wakil Ketua }} {{nama:"+long+"}} {{nama:A &amp; B}}", nil))
	for _, bad := range []string{"nama:", "nama:   ", "nama:" + long + "é", "nama:<strong>Ketua</strong>", "nama", "Nama:Ketua"} {
		require.Len(t, unknownPlaceholders("{{"+bad+"}}", nil), 1, bad)
	}
}

// Review Focus 4: surat lama (tanpa isian, tabel bergaris) tercetak sama; CSS blok hanya menyentuh table[data-layout].
func TestLayoutCSSLeavesPlainTablesAlone(t *testing.T) {
	const body = "<p>{{nomor}}</p><table><tbody><tr><td><p>a</p></td></tr></tbody></table>"
	got := renderOfficers(body, "")
	require.Contains(t, got, "<p>007/UM</p><table><tbody><tr><td><p>a</p></td></tr></tbody></table></body>")

	doc := pdf.LetterLayout(pdf.OrgInfo{Name: "Org"}, nil, nil, "")
	css := doc[strings.Index(doc, "<style>")+len("<style>") : strings.Index(doc, "</style>")]
	var old, layout []string
	for _, line := range strings.Split(strings.TrimSpace(css), "\n") {
		if strings.HasPrefix(line, "table[data-layout") {
			layout = append(layout, line)
		} else {
			old = append(old, line)
		}
	}
	require.Equal(t, `body{font-family:'Liberation Serif','Times New Roman',serif;font-size:12pt;line-height:1.4;margin:0}
.kop{display:flex;align-items:center;gap:16px;border-bottom:4px double #000;padding-bottom:8px;margin-bottom:16px}
.kop img{width:80px;height:80px;object-fit:contain}
.kop .t{flex:1;text-align:center}
.kop .t div{margin:0}.kop .t .n{font-size:16pt;font-weight:bold}
table{border-collapse:collapse}td,th{border:1px solid #000;padding:2px 6px}`, strings.Join(old, "\n"))
	require.NotEmpty(t, layout)
	for _, line := range layout {
		selectors, _, _ := strings.Cut(line, "{")
		for _, sel := range strings.Split(selectors, ",") {
			require.True(t, strings.HasPrefix(sel, "table[data-layout"), sel)
		}
		require.Equal(t, 1, strings.Count(line, "{"), "satu aturan per baris: %s", line)
	}
	for _, want := range []string{"table-layout:fixed", "width:100%", "border:0", "vertical-align:top", "margin:0", "width:3.5cm", "width:.5cm", "width:60%", "text-align:center"} {
		require.Contains(t, strings.Join(layout, "\n"), want)
	}
}
