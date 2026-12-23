package signup

import (
	"fmt"
	"html"

	"github.com/takmirin/api/internal/platform/mail"
)

// verificationEmail menyusun email verifikasi. Judulnya tetap: teks isian pendaftar hanya masuk ke isi,
// sudah ditolak bila memuat baris baru, dan di-escape di bagian HTML.
func verificationEmail(to, fullName, orgName, orgURL, link string) mail.Message {
	const (
		intro  = "Ada permintaan pendaftaran organisasi di Takmirin atas nama berikut."
		action = "Untuk mengaktifkannya, buka tautan ini (berlaku 24 jam, sekali pakai):"
		ignore = "Jika Anda tidak merasa mendaftar, abaikan email ini. Tanpa tautan itu dibuka, tidak ada yang dibuat."
	)
	text := fmt.Sprintf("Halo %s,\n\n%s\n\nNama admin: %s\nEmail: %s\nOrganisasi: %s\nAlamat: %s\n\n%s\n%s\n\n%s\n",
		fullName, intro, fullName, to, orgName, orgURL, action, link, ignore)
	e := html.EscapeString
	body := fmt.Sprintf(`<p>Halo %s,</p><p>%s</p><p>Nama admin: %s<br>Email: %s<br>Organisasi: %s<br>Alamat: %s</p>`+
		`<p>%s</p><p><a href="%s">%s</a></p><p>%s</p>`,
		e(fullName), intro, e(fullName), e(to), e(orgName), e(orgURL), action, e(link), e(link), ignore)
	return mail.Message{To: to, Subject: "Verifikasi pendaftaran Takmirin", Text: text, HTML: body}
}
