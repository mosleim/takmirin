package mail

import (
	"context"
	"sync"

	"github.com/rs/zerolog"
)

// Queue membungkus Sender: kirim sinkron lewat Sender.Send, atau asinkron lewat Go.
type Queue struct {
	Sender Sender
	log    zerolog.Logger
	wg     sync.WaitGroup
}

// NewQueue membuat Queue di atas s.
func NewQueue(s Sender, log zerolog.Logger) *Queue { return &Queue{Sender: s, log: log} }

// Go mengirim di latar belakang, lepas dari konteks request; kegagalan hanya dicatat (tanpa isi email).
func (q *Queue) Go(m Message) {
	q.wg.Add(1)
	go func() {
		defer q.wg.Done()
		ctx, cancel := context.WithTimeout(context.Background(), timeout)
		defer cancel()
		if err := q.Sender.Send(ctx, m); err != nil {
			q.log.Error().Err(err).Str("subject", m.Subject).Msg("kirim email gagal")
		}
	}()
}

// Wait menunggu semua kiriman Go selesai (dipakai saat shutdown dan tes).
func (q *Queue) Wait() { q.wg.Wait() }
