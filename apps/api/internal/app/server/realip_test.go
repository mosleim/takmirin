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
