package signup

import (
	"errors"
	"regexp"
	"slices"
	"strings"
)

var slugRe = regexp.MustCompile(`^[a-z0-9-]{3,40}$`)

// builtinReserved alamat yang selalu terlarang; RESERVED_SLUGS menambahnya.
var builtinReserved = []string{"www", "api", "app", "admin", "mail", "signup", "files", "default-site"}

// ValidateSlug memeriksa bentuk alamat (sudah dinormalkan) dan daftar terlarang. Pesan error boleh ditampilkan.
func ValidateSlug(slug string, reserved []string) error {
	switch {
	case !slugRe.MatchString(slug):
		return errors.New("Alamat harus 3-40 karakter: huruf kecil, angka, atau tanda hubung") //nolint:staticcheck // pesan untuk pengguna
	case strings.HasPrefix(slug, "-") || strings.HasSuffix(slug, "-"):
		return errors.New("Alamat tidak boleh diawali atau diakhiri tanda hubung") //nolint:staticcheck // pesan untuk pengguna
	case strings.HasPrefix(slug, "xn--") || slices.Contains(builtinReserved, slug) || slices.Contains(reserved, slug):
		return errors.New("Alamat ini tidak bisa dipakai") //nolint:staticcheck // pesan untuk pengguna
	}
	return nil
}
