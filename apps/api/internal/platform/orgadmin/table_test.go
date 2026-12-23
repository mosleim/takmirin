package orgadmin_test

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/orgadmin"
)

func TestWriteTableNeutralizesControlCharacters(t *testing.T) {
	var buf bytes.Buffer
	at := time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC)
	require.NoError(t, orgadmin.WriteTable(&buf, []db.Organization{
		// baris palsu, tab, ESC, override bidi, dan pemisah baris Unicode
		{Slug: "spam", Name: "A\nal-hikmah\tB\r\x1b[2K\u202eC\u2028D\u009bE", Kind: "masjid", CreatedAt: at},
		{Slug: "biasa", Name: "Masjid Nurul 'Ilmi — Céria", Kind: "umum", CreatedAt: at},
	}))
	out := buf.String()

	lines := strings.Split(strings.TrimSuffix(out, "\n"), "\n")
	require.Len(t, lines, 3, out)
	require.Contains(t, lines[1], "A?al-hikmah?B??[2K?C?D?E")
	require.Contains(t, lines[2], "Masjid Nurul 'Ilmi — Céria")
	for _, bad := range []string{"\t", "\r", "\x1b", "\u202e", "\u2028", "\u009b"} {
		require.NotContains(t, out, bad)
	}
}
