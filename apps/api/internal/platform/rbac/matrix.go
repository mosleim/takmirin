// Package rbac: matriks role->permission (00-OVERVIEW §7) dan middleware Authorize berbasis x-permission/x-module.
package rbac

// Semua permission, urutan sama dengan 00-OVERVIEW §7.
var AllPermissions = []string{
	"users:manage", "org:read", "org:write", "structure:read", "structure:write",
	"members:read", "members:write", "members:import",
	"letters_in:read", "letters_in:write", "letters_in:dispose",
	"letters_out:read", "letters_out:write", "letters_out:review", "letters_out:void",
	"documents:read", "documents:write", "documents:sign", "audit:read", "pages:write",
	"schedule:read", "schedule:write", "kajian:read", "kajian:write",
	"kas:read", "kas:write", "kas:report", "donors:read", "donors:write",
}

// Role yang dikenal.
const (
	SuperAdmin = "super_admin"
	Ketua      = "ketua"
	Sekretaris = "sekretaris"
	Bendahara  = "bendahara"
	Anggota    = "anggota"
)

// Roles semua role.
var Roles = []string{SuperAdmin, Ketua, Sekretaris, Bendahara, Anggota}

var ketuaExcluded = map[string]bool{"users:manage": true, "org:write": true, "kas:write": true, "donors:write": true}

// Matrix: role -> permission yang diberikan. super_admin berisi semua permission (setara "*").
var Matrix = buildMatrix()

func buildMatrix() map[string]map[string]bool {
	set := func(perms ...string) map[string]bool {
		m := make(map[string]bool, len(perms))
		for _, p := range perms {
			m[p] = true
		}
		return m
	}
	m := map[string]map[string]bool{
		SuperAdmin: set(AllPermissions...),
		Sekretaris: set("org:read", "structure:read", "structure:write", "members:read", "members:write", "members:import",
			"letters_in:read", "letters_in:write", "letters_in:dispose", "letters_out:read", "letters_out:write", "letters_out:review",
			"documents:read", "documents:write", "documents:sign", "pages:write", "schedule:read", "schedule:write", "kajian:read", "kajian:write"),
		Bendahara: set("org:read", "structure:read", "members:read", "letters_in:read", "letters_out:read", "documents:read", "documents:sign",
			"schedule:read", "kajian:read", "kas:read", "kas:write", "kas:report", "donors:read", "donors:write"),
		Anggota: set("org:read", "structure:read", "members:read", "schedule:read", "kajian:read"),
	}
	ketua := map[string]bool{}
	for _, p := range AllPermissions {
		if !ketuaExcluded[p] {
			ketua[p] = true
		}
	}
	m[Ketua] = ketua
	return m
}

// Can true bila role memiliki perm.
func Can(role, perm string) bool { return Matrix[role][perm] }

// Permissions daftar permission role, berurutan seperti AllPermissions (untuk getMe).
func Permissions(role string) []string {
	out := make([]string, 0, len(Matrix[role]))
	for _, p := range AllPermissions {
		if Matrix[role][p] {
			out = append(out, p)
		}
	}
	return out
}
