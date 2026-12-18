// Package push mengirim Web Push (VAPID) dan memasang pengiriman otomatis untuk notifikasi baru (notify.OnCreate).
package push

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/rs/zerolog"

	"github.com/takmirin/api/internal/config"
)

// Subscription satu langganan push browser.
type Subscription struct {
	Endpoint string
	P256dh   string
	Auth     string
}

// Payload isi push; kompatibel dengan handler `push` di apps/web/src/sw.ts.
type Payload struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url,omitempty"`
}

// Sender mengirim satu payload; status adalah kode HTTP dari push service (0 bila gagal terkirim).
type Sender interface {
	Send(ctx context.Context, sub Subscription, p Payload) (status int, err error)
}

// Service mengirim lewat webpush-go dengan kunci VAPID.
type Service struct {
	pub, priv, subject string
	client             *http.Client
}

// NewService membuat Service dari pasangan kunci VAPID eksplisit.
func NewService(public, private, subject string) *Service {
	if subject == "" {
		subject = "mailto:admin@takmirin.local"
	}
	return &Service{pub: public, priv: private, subject: subject, client: &http.Client{Timeout: 5 * time.Second}}
}

// PublicKey kunci publik VAPID (applicationServerKey).
func (s *Service) PublicKey() string { return s.pub }

// Send mengenkripsi dan mengirim payload. Status 404/410 berarti langganan sudah tidak valid.
func (s *Service) Send(ctx context.Context, sub Subscription, p Payload) (int, error) {
	msg, err := json.Marshal(p)
	if err != nil {
		return 0, err
	}
	resp, err := webpush.SendNotificationWithContext(ctx, msg, &webpush.Subscription{
		Endpoint: sub.Endpoint, Keys: webpush.Keys{Auth: sub.Auth, P256dh: sub.P256dh},
	}, &webpush.Options{HTTPClient: s.client, Subscriber: s.subject, VAPIDPublicKey: s.pub, VAPIDPrivateKey: s.priv, TTL: 86400, Urgency: webpush.UrgencyNormal})
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return resp.StatusCode, fmt.Errorf("push service membalas %d", resp.StatusCode)
	}
	return resp.StatusCode, nil
}

var (
	defOnce sync.Once
	defSvc  *Service
	defErr  error
)

// Default mengembalikan Service tunggal proses ini dari konfigurasi (dipakai bersama oleh modul notifications
// dan dispatcher agar pasangan kunci sama). Kunci kosong: dev/test membuat pasangan sekali per proses
// (dengan peringatan; langganan lama tidak berlaku setelah restart); produksi wajib mengisi VAPID_*.
func Default(cfg config.Config, log zerolog.Logger) (*Service, error) {
	defOnce.Do(func() {
		if cfg.VapidPublic != "" && cfg.VapidPrivate != "" {
			defSvc = NewService(cfg.VapidPublic, cfg.VapidPrivate, cfg.VapidSubject)
			return
		}
		if !cfg.IsDev() && cfg.AppEnv != "test" {
			defErr = errors.New("push: VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY wajib diisi di luar dev")
			return
		}
		priv, pub, err := webpush.GenerateVAPIDKeys()
		if err != nil {
			defErr = err
			return
		}
		log.Warn().Msg("push: VAPID_* kosong; memakai pasangan kunci sementara (hanya untuk dev)")
		defSvc = NewService(pub, priv, cfg.VapidSubject)
	})
	return defSvc, defErr
}
