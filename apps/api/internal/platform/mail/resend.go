package mail

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const (
	resendURL = "https://api.resend.com"
	timeout   = 10 * time.Second
)

type resend struct {
	apiKey, from, baseURL string
	client                *http.Client
}

// NewResend membuat Sender untuk Resend HTTP API. baseURL kosong = https://api.resend.com.
func NewResend(apiKey, from, baseURL string) Sender {
	if baseURL == "" {
		baseURL = resendURL
	}
	return &resend{apiKey: apiKey, from: from, baseURL: strings.TrimRight(baseURL, "/"), client: &http.Client{
		Timeout: timeout,
		// Redirect tidak diikuti: POST yang berubah menjadi GET bisa dibalas 200 padahal email tidak terkirim.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

// Send memanggil POST /emails; status selain 2xx dianggap gagal.
func (r *resend) Send(ctx context.Context, m Message) error {
	body, err := json.Marshal(struct {
		From    string   `json:"from"`
		To      []string `json:"to"`
		Subject string   `json:"subject"`
		HTML    string   `json:"html"`
		Text    string   `json:"text"`
	}{r.from, []string{m.To}, m.Subject, m.HTML, m.Text})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.baseURL+"/emails", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+r.apiKey)
	req.Header.Set("Content-Type", "application/json")
	resp, err := r.client.Do(req)
	if err != nil {
		return fmt.Errorf("resend: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		detail, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return fmt.Errorf("resend membalas %d: %s", resp.StatusCode, detail)
	}
	return nil
}
