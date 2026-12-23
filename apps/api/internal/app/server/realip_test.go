package server

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRealIPMultipleXFFHeaders(t *testing.T) {
	var got string
	h := realIP("10.0.0.0/8")(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { got = r.RemoteAddr }))
	req := httptest.NewRequest("GET", "/", nil)
	req.RemoteAddr = "10.0.0.1:5555"
	req.Header.Add("X-Forwarded-For", "1.2.3.4") // dipalsukan klien
	req.Header.Add("X-Forwarded-For", "198.51.100.9, 10.0.0.2")
	h.ServeHTTP(httptest.NewRecorder(), req)
	if got != "198.51.100.9" {
		t.Fatalf("got %q", got)
	}
	req = httptest.NewRequest("GET", "/", nil)
	req.RemoteAddr = "203.0.113.5:1"
	req.Header.Set("X-Forwarded-For", "1.2.3.4")
	h.ServeHTTP(httptest.NewRecorder(), req)
	if got != "203.0.113.5:1" {
		t.Fatalf("untrusted peer: got %q", got)
	}
}

// Proxy lazim meneruskan X-Real-IP kiriman klien apa adanya, jadi X-Forwarded-For yang menentukan.
func TestRealIPPrefersForwardedForOverRealIP(t *testing.T) {
	var got string
	h := realIP("10.0.0.0/8")(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { got = r.RemoteAddr }))
	const peer = "10.0.0.1:5555"
	for _, tc := range []struct {
		name, want string
		xff        []string
	}{
		{"keduanya ada", "198.51.100.9", []string{"198.51.100.9"}},
		{"XFF tak terbaca", peer, []string{"sampah"}},
		{"XFF kosong", peer, []string{""}},
		{"XFF hanya proxy", peer, []string{"10.0.0.2"}},
		{"tanpa XFF", "1.2.3.4", nil},
	} {
		req := httptest.NewRequest("GET", "/", nil)
		req.RemoteAddr = peer
		req.Header.Set("X-Real-IP", "1.2.3.4") // dipalsukan klien
		for _, v := range tc.xff {
			req.Header.Add("X-Forwarded-For", v)
		}
		h.ServeHTTP(httptest.NewRecorder(), req)
		if got != tc.want {
			t.Errorf("%s: dapat %q, ingin %q", tc.name, got, tc.want)
		}
	}
}
