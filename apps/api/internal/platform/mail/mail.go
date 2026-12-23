// Package mail mengirim email transaksional (verifikasi pendaftaran, lupa sandi) lewat Resend.
package mail

import (
	"context"

	"github.com/rs/zerolog"
)

// Message satu email untuk satu penerima.
type Message struct{ To, Subject, Text, HTML string }

// Sender mengirim satu email secara sinkron.
type Sender interface {
	Send(ctx context.Context, m Message) error
}

// LogSender menulis email ke log alih-alih mengirim. Hanya untuk APP_ENV=dev (RESEND_API_KEY=log):
// isinya memuat tautan bertoken.
type LogSender struct{ Log zerolog.Logger }

// Send mencatat penerima, judul, dan isi teks.
func (s LogSender) Send(_ context.Context, m Message) error {
	s.Log.Info().Str("to", m.To).Str("subject", m.Subject).Str("text", m.Text).Msg("email (tidak dikirim)")
	return nil
}
