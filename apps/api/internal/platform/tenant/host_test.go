package tenant

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/config"
)

func TestLabel(t *testing.T) {
	for _, c := range []struct {
		host, want string
		ok         bool
	}{
		{"org-a.induk.test", "org-a", true},
		{"Org-A.Induk.Test:443", "org-a", true},
		{"org-a.induk.test.", "org-a", true},
		{"Org-A.Induk.Test:443.", "org-a", true},
		{"induk.test", "", false},
		{".induk.test", "", false},
		{"a.b.induk.test", "", false},
		{"org-a.lain.test", "", false},
		{"org-ainduk.test", "", false},
		{"127.0.0.1:8080", "", false},
		{"[::1]:8080", "", false},
		{"", "", false},
	} {
		got, ok := Label(c.host, "induk.test")
		require.Equal(t, c.ok, ok, c.host)
		require.Equal(t, c.want, got, c.host)
	}
	// Tanpa domain induk (mode satu organisasi) tidak ada label.
	_, ok := Label("org-a.induk.test", "")
	require.False(t, ok)
}

func TestPublicURL(t *testing.T) {
	single := config.Config{PublicBaseURL: "https://app.test/"}
	require.Equal(t, "https://app.test", PublicURL(single, "org-a"))
	multi := config.Config{PublicBaseURL: "http://localhost:5173", BaseDomain: "induk.test"}
	require.Equal(t, "http://org-a.induk.test:5173", PublicURL(multi, "org-a"))
	noPort := config.Config{PublicBaseURL: "https://app.test/", BaseDomain: "induk.test"}
	require.Equal(t, "https://org-a.induk.test", PublicURL(noPort, "org-a"))
}
