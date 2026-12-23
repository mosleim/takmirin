package server

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// realIP menggantikan middleware.RealIP: X-Forwarded-For / X-Real-IP hanya dipercaya bila peer langsung
// (RemoteAddr) termasuk trusted proxy. Tanpa konfigurasi, RemoteAddr dipakai apa adanya (anti-spoofing
// untuk rate limit login dan IP audit).
func realIP(trusted string) func(http.Handler) http.Handler {
	var prefixes []netip.Prefix
	for _, t := range strings.Split(trusted, ",") {
		t = strings.TrimSpace(t)
		if t == "" {
			continue
		}
		if p, err := netip.ParsePrefix(t); err == nil {
			prefixes = append(prefixes, p)
		} else if a, err := netip.ParseAddr(t); err == nil {
			prefixes = append(prefixes, netip.PrefixFrom(a, a.BitLen()))
		}
	}
	isTrusted := func(a netip.Addr) bool {
		for _, p := range prefixes {
			if p.Contains(a.Unmap()) {
				return true
			}
		}
		return false
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			host, _, err := net.SplitHostPort(r.RemoteAddr)
			if err != nil {
				host = r.RemoteAddr
			}
			peer, perr := netip.ParseAddr(host)
			if perr == nil && isTrusted(peer) {
				if ip := clientFromHeaders(r, isTrusted); ip != "" {
					r.RemoteAddr = ip
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// clientFromHeaders: entri X-Forwarded-For paling kanan yang bukan proxy tepercaya. X-Real-IP hanya dipakai
// bila X-Forwarded-For tidak ada sama sekali: proxy lazim meneruskan X-Real-IP kiriman klien apa adanya.
// "" = tidak ada alamat yang bisa dipercaya (pakai alamat peer).
func clientFromHeaders(r *http.Request, isTrusted func(netip.Addr) bool) string {
	xff := r.Header.Values("X-Forwarded-For")
	if len(xff) == 0 {
		if a, err := netip.ParseAddr(strings.TrimSpace(r.Header.Get("X-Real-IP"))); err == nil {
			return a.String()
		}
		return ""
	}
	parts := strings.Split(strings.Join(xff, ","), ",")
	for i := len(parts) - 1; i >= 0; i-- {
		a, err := netip.ParseAddr(strings.TrimSpace(parts[i]))
		if err != nil {
			return ""
		}
		if !isTrusted(a) {
			return a.String()
		}
	}
	return ""
}
