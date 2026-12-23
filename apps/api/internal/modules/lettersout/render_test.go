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
