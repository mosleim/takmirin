package auth_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/auth"
)

func TestPasswordHashVerify(t *testing.T) {
	h, err := auth.Hash("Rahasia123!")
	require.NoError(t, err)
	require.Contains(t, h, "$argon2id$v=19$m=65536,t=3,p=2$")
	ok, err := auth.Verify("Rahasia123!", h)
	require.NoError(t, err)
	require.True(t, ok)
	ok, _ = auth.Verify("salah", h)
	require.False(t, ok)
	_, err = auth.Verify("x", "bukan-hash")
	require.Error(t, err)
}

func TestJWTRoundTripAndTamper(t *testing.T) {
	m := auth.NewManager("secret-secret-secret-secret", false)
	c := auth.Claims{UserID: uuid.New(), OrgID: uuid.New(), Role: "ketua"}
	tok, exp, err := m.IssueAccess(c)
	require.NoError(t, err)
	require.WithinDuration(t, time.Now().Add(auth.AccessTTL), exp, 5*time.Second)
	got, err := m.ParseAccess(tok)
	require.NoError(t, err)
	require.Equal(t, c, got)
	_, err = auth.NewManager("lain-lain-lain-lain-lain", false).ParseAccess(tok)
	require.Error(t, err)
	_, err = m.ParseAccess(tok + "x")
	require.Error(t, err)
}

func TestRefreshTokenHash(t *testing.T) {
	raw, hash, err := auth.NewRefreshToken()
	require.NoError(t, err)
	require.Len(t, raw, 43)
	require.Equal(t, hash, auth.HashToken(raw))
	require.Len(t, hash, 64)
}

func TestCSRFMiddleware(t *testing.T) {
	h := auth.CSRF(nil)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(204) }))
	do := func(method, cookie, header string) int {
		r := httptest.NewRequest(method, "/x", nil)
		if cookie != "" {
			r.AddCookie(&http.Cookie{Name: auth.CookieCSRF, Value: cookie})
		}
		if header != "" {
			r.Header.Set(auth.HeaderCSRF, header)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	require.Equal(t, 204, do("GET", "", ""))
	require.Equal(t, 403, do("POST", "", ""))
	require.Equal(t, 403, do("POST", "a", ""))
	require.Equal(t, 403, do("DELETE", "a", "b"))
	require.Equal(t, 204, do("PATCH", "a", "a"))
}

func TestLimiter(t *testing.T) {
	l := auth.NewLimiter(5, time.Minute)
	for i := 0; i < 5; i++ {
		require.False(t, l.Blocked("k"))
		l.Fail("k")
	}
	require.True(t, l.Blocked("k"))
	require.False(t, l.Blocked("lain"))
	l.Reset("k")
	require.False(t, l.Blocked("k"))
}
