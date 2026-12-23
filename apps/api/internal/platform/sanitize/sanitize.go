// Package sanitize: pembersihan HTML dari klien (isi surat) dengan allowlist ketat.
package sanitize

import (
	"regexp"

	"github.com/microcosm-cc/bluemonday"
)

var textAlign = regexp.MustCompile(`^(left|right|center|justify)$`)

var htmlPolicy = func() *bluemonday.Policy {
	p := bluemonday.NewPolicy()
	p.AllowElements("p", "br", "strong", "em", "u", "s", "ul", "ol", "li", "h1", "h2", "h3", "h4",
		"blockquote", "table", "thead", "tbody", "tr", "th", "td", "span", "hr")
	// Satu-satunya atribut style yang boleh: text-align (editor menaruhnya pada blok/inline).
	p.AllowAttrs("style").OnElements("p", "span", "h1", "h2", "h3", "h4", "th", "td")
	p.AllowStyles("text-align").Matching(textAlign).OnElements("p", "span", "h1", "h2", "h3", "h4", "th", "td")
	p.AllowAttrs("colspan", "rowspan").Matching(regexp.MustCompile(`^\d{1,2}$`)).OnElements("th", "td")
	// Blok tata letak editor; lebarnya diatur CSS per jenis (pdf.LetterLayout).
	p.AllowAttrs("data-layout").Matching(regexp.MustCompile(`^(kepala|baris|polos|ttd)$`)).OnElements("table")
	return p
}()

var plainPolicy = bluemonday.StrictPolicy()

// HTML membersihkan HTML surat sesuai allowlist (tag di luar daftar dibuang, script/event handler hilang).
func HTML(in string) string { return htmlPolicy.Sanitize(in) }

// Plain membuang semua tag HTML.
func Plain(in string) string { return plainPolicy.Sanitize(in) }
