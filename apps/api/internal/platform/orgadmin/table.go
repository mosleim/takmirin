package orgadmin

import (
	"fmt"
	"io"
	"strings"
	"text/tabwriter"
	"unicode"

	db "github.com/takmirin/api/internal/db/gen"
)

// WriteTable mencetak daftar organisasi untuk terminal pengelola.
func WriteTable(out io.Writer, orgs []db.Organization) error {
	w := tabwriter.NewWriter(out, 0, 0, 2, ' ', 0)
	fmt.Fprintln(w, "SLUG\tNAMA\tJENIS\tDIBUAT")
	for _, o := range orgs {
		fmt.Fprintf(w, "%s\t%s\t%s\t%s\n", printable(o.Slug), printable(o.Name), printable(o.Kind), o.CreatedAt.Format("2006-01-02"))
	}
	return w.Flush()
}

// printable mengganti karakter kontrol, format (mis. override bidi), dan pemisah baris dengan "?". Teksnya diisi
// penyewa; tanpa ini nama bisa memalsukan baris atau menyembunyikan slug di terminal.
func printable(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.In(r, unicode.Cf, unicode.Zl, unicode.Zp) {
			return '?'
		}
		return r
	}, s)
}
