package sanitize_test

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/sanitize"
)

func TestHTML(t *testing.T) {
	in := `<p style="text-align:center;color:red" onclick="x()">Halo <strong>dunia</strong></p><script>alert(1)</script><a href="javascript:x">l</a><img src=x onerror=y>`
	out := sanitize.HTML(in)
	require.Contains(t, out, `<p style="text-align: center">Halo <strong>dunia</strong></p>`)
	for _, bad := range []string{"script", "onclick", "onerror", "color", "javascript", "<img", "<a "} {
		require.NotContains(t, out, bad)
	}
}

func TestPlain(t *testing.T) {
	require.Equal(t, "ab", sanitize.Plain("<b>a</b><i>b</i>"))
}

func TestHTMLLayoutTables(t *testing.T) {
	for _, v := range []string{"kepala", "baris", "polos", "ttd"} {
		in := `<table data-layout="` + v + `"><tbody><tr><td>x</td></tr></tbody></table>`
		require.Equal(t, in, sanitize.HTML(in))
	}
	for _, v := range []string{"lain", "ttd x", "TTD", ""} {
		require.Equal(t, `<table><tbody></tbody></table>`, sanitize.HTML(`<table data-layout="`+v+`"><tbody></tbody></table>`), v)
	}
	out := sanitize.HTML(`<p data-layout="ttd">x</p><table><tbody><tr data-layout="ttd"><td data-layout="ttd" data-x="1">y</td></tr></tbody></table>`)
	require.NotContains(t, out, "data-")
}
