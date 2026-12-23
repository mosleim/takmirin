package documents

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/config"
)

func TestVerifyURL(t *testing.T) {
	require.Equal(t, "https://app.test/verifikasi/ABC",
		verifyURL(config.Config{PublicBaseURL: "https://app.test"}, "org-a", "ABC"))
	require.Equal(t, "https://org-a.induk.test/verifikasi/ABC",
		verifyURL(config.Config{PublicBaseURL: "https://x.test", BaseDomain: "induk.test"}, "org-a", "ABC"))
}
