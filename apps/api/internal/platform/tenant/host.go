// Package tenant menentukan organisasi dari host permintaan (<slug>.<BASE_DOMAIN>).
package tenant

import (
	"net"
	"net/url"
	"strings"

	"github.com/takmirin/api/internal/config"
)

// Label mengembalikan label subdomain tunggal dari host terhadap domain induk base.
// Huruf besar, port, dan titik di akhir diabaikan. Domain induk sendiri, label
// bertingkat, dan host lain bukan organisasi (ok false).
func Label(host, base string) (label string, ok bool) {
	if base == "" {
		return "", false
	}
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	host = strings.TrimSuffix(strings.ToLower(host), ".")
	label, ok = strings.CutSuffix(host, "."+base)
	if !ok || label == "" || strings.Contains(label, ".") {
		return "", false
	}
	return label, true
}

// PublicURL adalah alamat dasar publik organisasi slug, tanpa garis miring di akhir.
// Mode satu domain: PUBLIC_BASE_URL. Mode subdomain: skema dan port PUBLIC_BASE_URL
// dengan host slug.BASE_DOMAIN.
func PublicURL(cfg config.Config, slug string) string {
	if cfg.BaseDomain == "" {
		return strings.TrimRight(cfg.PublicBaseURL, "/")
	}
	u := url.URL{Scheme: "https", Host: slug + "." + cfg.BaseDomain}
	if p, err := url.Parse(cfg.PublicBaseURL); err == nil && p.Host != "" {
		u.Scheme = p.Scheme
		if port := p.Port(); port != "" {
			u.Host = net.JoinHostPort(u.Host, port)
		}
	}
	return u.String()
}
