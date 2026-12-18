package lettersout

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/seq"
)

func TestPlaceholders(t *testing.T) {
	require.Empty(t, unknownPlaceholders("<p>{{nomor}} {{ tanggal }} {{perihal}} {{penerima}} {{org}} {{alamat_org}}</p>"))
	require.Equal(t, []string{"foo", "bar"}, unknownPlaceholders("{{foo}} {{nomor}} {{bar}} {{foo}}"))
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
