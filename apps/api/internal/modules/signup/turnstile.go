package signup

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

const turnstileURL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

var turnstileClient = &http.Client{
	Timeout:       5 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

// verifyTurnstile menanyakan token ke siteverify. false = token ditolak; error = pemeriksaan tidak bisa
// dilakukan (gagal tertutup). Kunci rahasia hanya dikirim di body, tidak pernah masuk pesan error.
func verifyTurnstile(ctx context.Context, endpoint, secret, token, ip string) (bool, error) {
	if endpoint == "" {
		endpoint = turnstileURL
	}
	body := url.Values{"secret": {secret}, "response": {token}, "remoteip": {ip}}.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(body))
	if err != nil {
		return false, fmt.Errorf("turnstile: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := turnstileClient.Do(req)
	if err != nil {
		return false, fmt.Errorf("turnstile: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false, fmt.Errorf("turnstile membalas %d", resp.StatusCode)
	}
	var out struct {
		Success    bool     `json:"success"`
		ErrorCodes []string `json:"error-codes"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return false, fmt.Errorf("turnstile: %w", err)
	}
	// Salah setel kunci harus tampak di log server, bukan menyalahkan pendaftar.
	if slices.Contains(out.ErrorCodes, "invalid-input-secret") {
		return false, fmt.Errorf("turnstile: TURNSTILE_SECRET_KEY ditolak")
	}
	return out.Success, nil
}
