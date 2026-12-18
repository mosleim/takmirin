package documents

import (
	"encoding/base64"
	"fmt"
	"html"
	"strings"
	"time"

	_ "time/tzdata" // zona waktu org tersedia walau image runtime tanpa tzdata
)

var bulan = [...]string{"Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"}

var roleLabel = map[string]string{
	"super_admin": "Administrator", "ketua": "Ketua", "sekretaris": "Sekretaris", "bendahara": "Bendahara", "anggota": "Anggota",
}

type sheetSigner struct {
	Order    int
	Name     string
	Role     string
	SignedAt time.Time
	Image    []byte // PNG tanda tangan
}

type sheetData struct {
	Title      string
	VerifyCode string
	VerifyURL  string
	SHA256     string
	Signers    []sheetSigner
	QR         []byte
}

func formatWaktu(t time.Time, loc *time.Location) string {
	t = t.In(loc)
	return fmt.Sprintf("%d %s %d %02d:%02d %s", t.Day(), bulan[t.Month()-1], t.Year(), t.Hour(), t.Minute(), t.Format("MST"))
}

func loadZone(name string) *time.Location {
	if loc, err := time.LoadLocation(name); err == nil {
		return loc
	}
	return time.FixedZone("WIB", 7*3600)
}

// sheetBody menyusun isi HTML Lembar Pengesahan (dibungkus pdf.LetterLayout oleh pemanggil).
func sheetBody(d sheetData, loc *time.Location) string {
	var b strings.Builder
	esc := html.EscapeString
	b.WriteString(`<style>.s th{background:#eee}.s td{vertical-align:middle}.s img{max-width:140px;max-height:60px}.m{font-family:monospace;font-size:10pt;word-break:break-all}</style>`)
	b.WriteString(`<h2 style="text-align:center;margin:0 0 12px">LEMBAR PENGESAHAN</h2>`)
	b.WriteString(`<p>Judul dokumen: <b>` + esc(d.Title) + `</b></p>`)
	b.WriteString(`<p>Kode verifikasi: <b class="m">` + esc(d.VerifyCode) + `</b><br>SHA-256 dokumen asli:<br><span class="m">` + esc(d.SHA256) + `</span></p>`)
	b.WriteString(`<table class="s" style="width:100%"><tr><th>No</th><th>Nama</th><th>Jabatan</th><th>Tanda Tangan</th><th>Waktu</th></tr>`)
	for _, s := range d.Signers {
		img := ""
		if len(s.Image) > 0 {
			img = `<img alt="" src="data:image/png;base64,` + base64.StdEncoding.EncodeToString(s.Image) + `">`
		}
		role := roleLabel[s.Role]
		if role == "" {
			role = s.Role
		}
		fmt.Fprintf(&b, `<tr><td style="text-align:center">%d</td><td>%s</td><td>%s</td><td style="text-align:center">%s</td><td>%s</td></tr>`,
			s.Order, esc(s.Name), esc(role), img, esc(formatWaktu(s.SignedAt, loc)))
	}
	b.WriteString(`</table>`)
	b.WriteString(`<div style="margin-top:20px;display:flex;gap:16px;align-items:center">`)
	b.WriteString(`<img alt="QR verifikasi" width="120" height="120" src="data:image/png;base64,` + base64.StdEncoding.EncodeToString(d.QR) + `">`)
	b.WriteString(`<div>Pindai QR atau buka:<br><span class="m">` + esc(d.VerifyURL) + `</span></div></div>`)
	b.WriteString(`<p style="margin-top:20px;font-size:10pt"><i>Dokumen ini ditandatangani secara elektronik.</i></p>`)
	return b.String()
}
