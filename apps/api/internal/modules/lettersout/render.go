package lettersout

import (
	"fmt"
	"html"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/lettersout/api"
)

// placeholders yang diizinkan di templat/isi surat.
var placeholderNames = map[string]bool{"nomor": true, "tanggal": true, "perihal": true, "penerima": true, "org": true, "alamat_org": true}

var placeholderRe = regexp.MustCompile(`\{\{\s*([^{}]*?)\s*\}\}`)

const unnumbered = "[BELUM DIBERI NOMOR]"

const (
	officerPrefix = "nama:" // {{nama:Jabatan}} = nama pemegang jabatan di periode aktif
	maxTitleRunes = 200     // sama dengan maxLength judul jabatan di openapi.yaml
)

// normalizeTitle meringkas tiap deretan spasi (termasuk spasi tak-putus) menjadi satu spasi.
func normalizeTitle(s string) string { return strings.Join(strings.Fields(s), " ") }

// officerTitle jabatan dari isi placeholder "nama:<Jabatan>" pada HTML tersanitasi (entitas dikembalikan).
// Tag di dalam placeholder tidak diterima.
func officerTitle(name string) (string, bool) {
	rest, ok := strings.CutPrefix(name, officerPrefix)
	if !ok || strings.ContainsAny(rest, "<>") {
		return "", false
	}
	title := normalizeTitle(html.UnescapeString(rest))
	n := utf8.RuneCountInString(title)
	return title, n > 0 && n <= maxTitleRunes
}

// officerName pemegang pertama jabatan itu (huruf besar/kecil diabaikan); officers sudah urut struktur.
func officerName(officers []db.ListActivePeriodOfficersRow, title string) (string, bool) {
	for _, o := range officers {
		if strings.EqualFold(normalizeTitle(o.Title), title) {
			return o.Name, true
		}
	}
	return "", false
}

// officerTitles jabatan yang dirujuk isi (urut kemunculan, unik tanpa membedakan huruf).
func officerTitles(body string) []string {
	var out []string
	for _, m := range placeholderRe.FindAllStringSubmatch(body, -1) {
		title, ok := officerTitle(m[1])
		if ok && !slices.ContainsFunc(out, func(t string) bool { return strings.EqualFold(t, title) }) {
			out = append(out, title)
		}
	}
	return out
}

var monthsID = []string{"Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"}

// unknownPlaceholders mengembalikan nama placeholder tak dikenal (urut kemunculan, unik).
// {{isian.k}} dikenal hanya bila k ada di fields.
func unknownPlaceholders(body string, fields []api.LetterField) []string {
	var out []string
	seen := map[string]bool{}
	for _, f := range fields {
		seen[fieldPrefix+f.Key] = true
	}
	for _, m := range placeholderRe.FindAllStringSubmatch(body, -1) {
		if _, ok := officerTitle(m[1]); ok {
			continue
		}
		if !placeholderNames[m[1]] && !seen[m[1]] {
			seen[m[1]] = true
			out = append(out, m[1])
		}
	}
	return out
}

func hasNomorPlaceholder(body string) bool {
	for _, m := range placeholderRe.FindAllStringSubmatch(body, -1) {
		if m[1] == "nomor" {
			return true
		}
	}
	return false
}

// letterValues nilai pengisi placeholder (belum di-escape).
type letterValues struct {
	Nomor, Tanggal, Perihal, Penerima, Org, AlamatOrg string
	// Isian HTML siap sisip per nama "isian.<kunci>" (sudah di-escape, lihat fieldHTML).
	Isian map[string]string
	// Officers pemegang jabatan untuk {{nama:Jabatan}}.
	Officers []db.ListActivePeriodOfficersRow
}

func formatDateID(t time.Time) string {
	return fmt.Sprintf("%d %s %d", t.Day(), monthsID[t.Month()-1], t.Year())
}

// fillPlaceholders mengganti placeholder dengan nilai ter-escape, satu kali jalan (nilai tidak dibaca ulang);
// yang tak dikenal dibiarkan.
func fillPlaceholders(body string, v letterValues) string {
	vals := map[string]string{"nomor": v.Nomor, "tanggal": v.Tanggal, "perihal": v.Perihal, "penerima": v.Penerima, "org": v.Org, "alamat_org": v.AlamatOrg}
	return placeholderRe.ReplaceAllStringFunc(body, func(tok string) string {
		name := placeholderRe.FindStringSubmatch(tok)[1]
		if val, ok := vals[name]; ok {
			return html.EscapeString(val)
		}
		if val, ok := v.Isian[name]; ok {
			return val
		}
		if title, ok := officerTitle(name); ok {
			if holder, found := officerName(v.Officers, title); found {
				return html.EscapeString(holder)
			}
			return html.EscapeString("(" + title + ": belum terisi)")
		}
		return tok
	})
}

// headerBlock blok Nomor/Perihal/Kepada standar; dipakai bila isi surat tidak memuat {{nomor}} sendiri,
// sehingga nomor selalu tercetak pada PDF.
func headerBlock(v letterValues) string {
	esc := html.EscapeString
	var b strings.Builder
	b.WriteString(`<p style="text-align:right">` + esc(v.Tanggal) + `</p>`)
	b.WriteString(`<table style="border:0;margin-bottom:12px"><tbody>`)
	row := func(k, val string) {
		b.WriteString(`<tr><td style="border:0">` + k + `</td><td style="border:0">: ` + esc(val) + `</td></tr>`)
	}
	row("Nomor", v.Nomor)
	row("Perihal", v.Perihal)
	row("Kepada", v.Penerima)
	b.WriteString(`</tbody></table>`)
	return b.String()
}
