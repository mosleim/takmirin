package signup

import (
	"fmt"
	"html"

	"github.com/takmirin/api/internal/platform/mail"
)

// verificationEmail menyusun email verifikasi. Nama organisasi dan nama admin sengaja tidak dimuat: keduanya
// ditulis peminta anonim dan bisa dipakai menyisipkan tautan (domain polos pun ditautkan klien email) atau
// pesan palsu ke email dari domain pengelola.
func verificationEmail(to, orgURL, link string) mail.Message {
	const (
		intro  = "Ada permintaan pendaftaran organisasi di Takmirin dengan email dan alamat berikut."
		action = "Untuk mengaktifkannya, buka tautan ini (berlaku 24 jam, sekali pakai), lalu masukkan kata sandi yang Anda isi saat mendaftar:"
		ignore = "Jika Anda tidak merasa mendaftar, abaikan email ini. Tanpa tautan itu dibuka, tidak ada yang dibuat."
	)
	text := fmt.Sprintf("Halo,\n\n%s\n\nEmail: %s\nAlamat: %s\n\n%s\n%s\n\n%s\n", intro, to, orgURL, action, link, ignore)
	e := html.EscapeString
	body := fmt.Sprintf(`<p>Halo,</p><p>%s</p><p>Email: %s<br>Alamat: %s</p><p>%s</p><p><a href="%s">%s</a></p><p>%s</p>`,
		intro, e(to), e(orgURL), action, e(link), e(link), ignore)
	return mail.Message{To: to, Subject: "Verifikasi pendaftaran Takmirin", Text: text, HTML: body}
}
