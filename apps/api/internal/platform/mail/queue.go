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
	q.Later(context.Background(), func(context.Context) (Message, bool, error) { return m, true, nil })
}

// Later menyusun lalu mengirim satu email di latar belakang, sehingga pemanggil menjawab tanpa menunggu keduanya.
// build menerima nilai dari parent tanpa pembatalannya; ok=false = tidak ada yang dikirim.
func (q *Queue) Later(parent context.Context, build func(context.Context) (m Message, ok bool, err error)) {
	q.wg.Add(1)
	go func() {
		defer q.wg.Done()
		// Di luar jangkauan middleware recover: panic di sini tidak boleh mematikan server.
		defer func() {
			if p := recover(); p != nil {
				q.log.Error().Interface("panic", p).Msg("kirim email gagal")
			}
		}()
		ctx, cancel := context.WithTimeout(context.WithoutCancel(parent), timeout)
		defer cancel()
		m, ok, err := build(ctx)
		if err != nil {
			q.log.Error().Err(err).Msg("susun email gagal")
			return
		}
		if !ok {
			return
		}
		if err := q.Sender.Send(ctx, m); err != nil {
			q.log.Error().Err(err).Str("subject", m.Subject).Msg("kirim email gagal")
		}
	}()
}

// Wait menunggu semua kiriman Go selesai (dipakai saat shutdown dan tes).
func (q *Queue) Wait() { q.wg.Wait() }
