package files

import (
	"bytes"
	"net/http"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	mimePNG  = "image/png"
	mimeJPEG = "image/jpeg"
	mimeWebP = "image/webp"
	mimePDF  = "application/pdf"
	mimeCSV  = "text/csv"
)

var (
	imageMimes = []string{mimePNG, mimeJPEG, mimeWebP}
	docMimes   = []string{mimePDF, mimePNG, mimeJPEG}
)

// OwnerOnly sebagai readPerm: hanya pengunggah yang boleh mengunduh.
const ownerOnly = "owner"

// purposeRule aturan per purpose. uploadable=false: hanya dibuat sistem (lewat Service.Save), bukan klien.
type purposeRule struct {
	uploadable bool
	writePerm  string // izin untuk mengunggah dan menghapus (selain pembuat)
	readPerm   string // izin untuk mengunduh ("" = semua user terautentikasi org; ownerOnly = hanya pembuat)
	mimes      []string
	maxBytes   int64
	canPublic  bool // is_public boleh true
}

var rules = map[string]purposeRule{
	"logo":              {true, "org:write", "", imageMimes, 1 << 20, true},
	"signature":         {true, "documents:sign", ownerOnly, []string{mimePNG}, 300 << 10, false},
	"member_photo":      {true, "members:write", "members:read", imageMimes, 2 << 20, false},
	"letter_attachment": {true, "letters_in:write", "letters_in:read", docMimes, 10 << 20, false},
	"document":          {true, "documents:write", "documents:read", []string{mimePDF}, 20 << 20, false},
	"poster":            {true, "kajian:write", "kajian:read", imageMimes, 5 << 20, true},
	"kajian_material":   {true, "kajian:write", "kajian:read", docMimes, 20 << 20, false},
	"cash_attachment":   {true, "kas:write", "kas:read", docMimes, 5 << 20, false},
	"import_csv":        {true, "members:import", ownerOnly, []string{mimeCSV}, 5 << 20, false},
	// dibuat sistem (render PDF, kwitansi); tidak dapat diunggah klien
	"document_signed": {false, "documents:write", "documents:read", []string{mimePDF}, 20 << 20, false},
	"letter_pdf":      {false, "letters_out:write", "letters_out:read", []string{mimePDF}, 20 << 20, false},
	"receipt":         {false, "kas:write", "kas:read", []string{mimePDF}, 5 << 20, false},
}

// detectMime mendeteksi tipe dari isi (bukan header klien). CSV (teks polos) hanya diterima untuk
// purpose yang mengizinkan text/csv, dan ditolak bila tampak seperti markup (SVG/HTML/XML) atau biner.
func detectMime(data []byte, allowed []string) (string, bool) {
	head := data
	if len(head) > 512 {
		head = head[:512]
	}
	ct := http.DetectContentType(head)
	if i := strings.IndexByte(ct, ';'); i >= 0 {
		ct = ct[:i]
	}
	for _, a := range allowed {
		if a == ct {
			return ct, true
		}
	}
	for _, a := range allowed {
		if a == mimeCSV && ct == "text/plain" && looksLikeCSV(data) {
			return mimeCSV, true
		}
	}
	return ct, false
}

func looksLikeCSV(data []byte) bool {
	if !utf8.Valid(data) {
		return false
	}
	if t := bytes.TrimLeft(bytes.TrimPrefix(data, []byte("\xef\xbb\xbf")), " \t\r\n"); len(t) > 0 && t[0] == '<' {
		return false
	}
	for _, r := range string(data) {
		if unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t' {
			return false
		}
	}
	return true
}

// sanitizeName membersihkan nama asli: tanpa path, karakter kontrol, atau karakter berbahaya; maks 150 karakter.
func sanitizeName(n string) string {
	n = filepath.Base(strings.ReplaceAll(n, `\`, "/"))
	n = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`"<>:|?*/\`, r) {
			return -1
		}
		return r
	}, n)
	n = strings.Trim(n, " .")
	if r := []rune(n); len(r) > 150 {
		ext := filepath.Ext(n)
		if len([]rune(ext)) > 10 {
			ext = ""
		}
		n = string(r[:150-len([]rune(ext))]) + ext
	}
	if n == "" || n == "." || n == ".." {
		return "berkas"
	}
	return n
}
