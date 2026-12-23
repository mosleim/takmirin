package mail

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/rs/zerolog"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var msg = Message{To: "a@b.test", Subject: "Halo", Text: "teks", HTML: "<p>html</p>"}

func TestResendSend(t *testing.T) {
	status := http.StatusOK
	var got struct {
		From    string   `json:"from"`
		To      []string `json:"to"`
		Subject string   `json:"subject"`
		HTML    string   `json:"html"`
		Text    string   `json:"text"`
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, http.MethodPost, r.Method)
		assert.Equal(t, "/emails", r.URL.Path)
		assert.Equal(t, "Bearer kunci", r.Header.Get("Authorization"))
		assert.Equal(t, "application/json", r.Header.Get("Content-Type"))
		assert.NoError(t, json.NewDecoder(r.Body).Decode(&got))
		w.WriteHeader(status)
		_, _ = w.Write([]byte(`{"message":"domain belum diverifikasi"}`))
	}))
	defer srv.Close()
	s := NewResend("kunci", "Takmirin <no-reply@x.test>", srv.URL)

	require.NoError(t, s.Send(context.Background(), msg))
	assert.Equal(t, "Takmirin <no-reply@x.test>", got.From)
	assert.Equal(t, []string{"a@b.test"}, got.To)
	assert.Equal(t, "Halo", got.Subject)
	assert.Equal(t, "<p>html</p>", got.HTML)
	assert.Equal(t, "teks", got.Text)

	status = http.StatusUnprocessableEntity
	err := s.Send(context.Background(), msg)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "422")
	assert.NotContains(t, err.Error(), "kunci")
}

// Redirect tidak diikuti: POST yang berubah menjadi GET bisa dibalas 200 padahal email tidak terkirim.
func TestResendRedirectIsError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/emails" {
			http.Redirect(w, r, "/lain", http.StatusFound)
		}
	}))
	defer srv.Close()
	require.Error(t, NewResend("k", "f@x.test", srv.URL).Send(context.Background(), msg))
}

type fakeSender struct {
	mu   sync.Mutex
	sent []Message
	err  error
}

func (f *fakeSender) Send(_ context.Context, m Message) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sent = append(f.sent, m)
	return f.err
}

func TestQueueGoWaitsAndLogsError(t *testing.T) {
	var out bytes.Buffer
	f := &fakeSender{err: errors.New("gagal kirim")}
	q := NewQueue(f, zerolog.New(&out))
	q.Go(msg)
	q.Wait()
	assert.Equal(t, []Message{msg}, f.sent)
	assert.Contains(t, out.String(), "gagal kirim")
	assert.NotContains(t, out.String(), msg.Text, "isi email (bisa memuat token) tidak masuk log")
}

func TestLogSenderLogsBody(t *testing.T) {
	var out bytes.Buffer
	require.NoError(t, LogSender{Log: zerolog.New(&out)}.Send(context.Background(), msg))
	assert.Contains(t, out.String(), "a@b.test")
	assert.Contains(t, out.String(), "teks")
}
