package lettersout

// Isian khusus: definisi per templat (disalin ke surat) dan nilainya.

import (
	"encoding/json"
	"html"
	"regexp"
	"strings"
	"time"

	"github.com/takmirin/api/internal/modules/lettersout/api"
)

const (
	maxFields    = 20
	fieldPrefix  = "isian."
	blankPreview = "……" // isian kosong pada pratinjau; PDF final memakai ""
)

var (
	clockRe = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
	daysID  = []string{"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"}
)

// decodeFields membaca kolom jsonb definisi isian; hasilnya tidak pernah nil.
func decodeFields(b []byte) []api.LetterField {
	out := []api.LetterField{}
	if json.Unmarshal(b, &out) != nil || out == nil {
		return []api.LetterField{}
	}
	return out
}

// decodeValues membaca kolom jsonb nilai isian; hasilnya tidak pernah nil.
func decodeValues(b []byte) map[string]string {
	out := map[string]string{}
	if json.Unmarshal(b, &out) != nil || out == nil {
		return map[string]string{}
	}
	return out
}

// cleanFields merapikan label dan memastikan jumlah serta keunikan kunci (bentuk lain diperiksa kontrak).
func cleanFields(in []api.LetterField) ([]api.LetterField, error) {
	if len(in) > maxFields {
		return nil, fieldErr("fields", "Isian maksimal 20")
	}
	out := make([]api.LetterField, len(in))
	seen := map[string]bool{}
	for i, f := range in {
		f.Label = strings.TrimSpace(f.Label)
		if f.Label == "" {
			return nil, fieldErr("fields", "Label isian wajib diisi")
		}
		if seen[f.Key] {
			return nil, fieldErr("fields", "Kunci isian tidak boleh sama: "+f.Key)
		}
		seen[f.Key] = true
		out[i] = f
	}
	return out, nil
}

func validValue(t api.LetterFieldType, v string) bool {
	switch t {
	case api.Date:
		_, err := time.Parse(time.DateOnly, v)
		return err == nil
	case api.Time:
		return clockRe.MatchString(v)
	}
	return true
}

// checkValues membuang kunci tak terdefinisi dan menolak tanggal/jam yang salah bentuk. Kosong diperbolehkan (draf).
func checkValues(fields []api.LetterField, in map[string]string) (map[string]string, error) {
	out := map[string]string{}
	for _, f := range fields {
		v, ok := in[f.Key]
		if !ok {
			continue
		}
		if v != "" && !validValue(f.Type, v) {
			msg := f.Label + " harus berupa tanggal (YYYY-MM-DD)"
			if f.Type == api.Time {
				msg = f.Label + " harus berupa jam (HH:MM)"
			}
			return nil, fieldErr("field_values."+f.Key, msg)
		}
		out[f.Key] = v
	}
	return out, nil
}

// keptValues nilai tersimpan yang masih cocok dengan definisi baru (ganti templat).
func keptValues(fields []api.LetterField, stored map[string]string) map[string]string {
	out := map[string]string{}
	for _, f := range fields {
		if v, ok := stored[f.Key]; ok && (v == "" || validValue(f.Type, v)) {
			out[f.Key] = v
		}
	}
	return out
}

// addReferenced menambahkan definisi dari templat untuk kunci yang dirujuk isi tetapi belum ada di surat.
func addReferenced(body string, have, fromTemplate []api.LetterField) []api.LetterField {
	missing := map[string]bool{}
	for _, name := range unknownPlaceholders(body, have) {
		if key, ok := strings.CutPrefix(name, fieldPrefix); ok {
			missing[key] = true
		}
	}
	for _, f := range fromTemplate {
		if missing[f.Key] {
			have = append(have, f)
		}
	}
	return have
}

// fieldHTML nilai tiap isian sebagai HTML yang aman, dikunci nama placeholder ("isian.<kunci>").
func fieldHTML(fields []api.LetterField, values map[string]string, blank string) map[string]string {
	out := make(map[string]string, len(fields))
	for _, f := range fields {
		out[fieldPrefix+f.Key] = formatValue(f.Type, values[f.Key], blank)
	}
	return out
}

func formatValue(t api.LetterFieldType, v, blank string) string {
	if strings.TrimSpace(v) == "" {
		return blank
	}
	switch t {
	case api.Date:
		if d, err := time.Parse(time.DateOnly, v); err == nil {
			return daysID[d.Weekday()] + ", " + formatDateID(d)
		}
	case api.Time:
		return html.EscapeString(strings.Replace(v, ":", ".", 1))
	case api.LongText:
		v = strings.ReplaceAll(strings.ReplaceAll(v, "\r\n", "\n"), "\r", "\n")
		return strings.ReplaceAll(html.EscapeString(v), "\n", "<br>")
	}
	return html.EscapeString(v)
}
