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
	"time"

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

type funcSender func(context.Context, Message) error

func (f funcSender) Send(ctx context.Context, m Message) error { return f(ctx, m) }

func build(m Message) func(context.Context) (Message, bool, error) {
	return func(context.Context) (Message, bool, error) { return m, true, nil }
}

func TestQueueRecoversPanic(t *testing.T) {
	var out bytes.Buffer
	q := NewQueue(funcSender(func(context.Context, Message) error { panic("meledak") }), zerolog.New(&out))
	q.Go(msg)
	q.Wait()
	assert.Contains(t, out.String(), "meledak")
	q.Later(context.Background(), func(context.Context) (Message, bool, error) { panic("saat menyusun") })
	q.Wait()
	assert.Contains(t, out.String(), "saat menyusun")
}

func TestQueueCloseDrainsThenRefuses(t *testing.T) {
	var out bytes.Buffer
	f := &fakeSender{}
	q := NewQueue(f, zerolog.New(&out))
	q.Go(msg)
	q.Close()
	require.Len(t, f.sent, 1, "Close menunggu yang sudah diterima")

	built := false
	q.Later(context.Background(), func(context.Context) (Message, bool, error) { built = true; return msg, true, nil })
	q.Go(msg)
	q.Close()
	assert.False(t, built)
	assert.Len(t, f.sent, 1)
	assert.Contains(t, out.String(), "antrean email ditutup")
}

// Pekerjaan berjalan terbatas, antrean penuh dibuang, dan pemanggil tidak pernah menunggu.
func TestQueueIsBounded(t *testing.T) {
	var out syncBuffer
	release := make(chan struct{})
	var mu sync.Mutex
	running, peak, sent := 0, 0, 0
	q := NewQueue(funcSender(func(context.Context, Message) error {
		mu.Lock()
		running++
		peak = max(peak, running)
		mu.Unlock()
		<-release
		mu.Lock()
		running--
		sent++
		mu.Unlock()
		return nil
	}), zerolog.New(&out))

	returned := make(chan struct{})
	go func() {
		for range maxPending + 10 {
			q.Later(context.Background(), build(msg))
		}
		close(returned)
	}()
	select {
	case <-returned:
	case <-time.After(5 * time.Second):
		t.Fatal("pemanggil tertahan")
	}
	close(release)
	q.Wait()
	assert.LessOrEqual(t, peak, maxRunning)
	assert.Equal(t, maxPending, sent)
	assert.Contains(t, out.String(), "antrean email penuh")
}

// Waktu yang dipakai menyusun (basis data) tidak memotong jatah waktu pengiriman.
func TestQueueSendHasOwnTimeout(t *testing.T) {
	const spent = 300 * time.Millisecond
	var left time.Duration
	q := NewQueue(funcSender(func(ctx context.Context, _ Message) error {
		deadline, ok := ctx.Deadline()
		require.True(t, ok)
		left = time.Until(deadline)
		return ctx.Err()
	}), zerolog.Nop())
	parent, cancel := context.WithCancel(context.Background())
	cancel()
	q.Later(parent, func(context.Context) (Message, bool, error) { time.Sleep(spent); return msg, true, nil })
	q.Wait()
	assert.Greater(t, left, timeout-spent/2)
}

type syncBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (s *syncBuffer) Write(p []byte) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.Write(p)
}

func (s *syncBuffer) String() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.String()
}

func TestLogSenderLogsBody(t *testing.T) {
	var out bytes.Buffer
	require.NoError(t, LogSender{Log: zerolog.New(&out)}.Send(context.Background(), msg))
	assert.Contains(t, out.String(), "a@b.test")
	assert.Contains(t, out.String(), "teks")
}
