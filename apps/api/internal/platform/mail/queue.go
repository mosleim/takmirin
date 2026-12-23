package mail

import (
	"context"
	"sync"
	"time"

	"github.com/rs/zerolog"
)

const (
	// maxPending: pekerjaan latar yang boleh menunggu atau berjalan; lebih dari itu dibuang.
	maxPending = 100
	// maxRunning: pekerjaan latar yang berjalan bersamaan (masing-masing memakai koneksi basis data dan HTTP).
	maxRunning = 4
	// buildTimeout: batas menyusun email (basis data); pengiriman punya batas sendiri.
	buildTimeout = 10 * time.Second
)

// Queue membungkus Sender: kirim sinkron lewat Sender.Send, atau asinkron lewat Go/Later.
type Queue struct {
	Sender  Sender
	log     zerolog.Logger
	wg      sync.WaitGroup
	mu      sync.Mutex // menjaga closed, agar wg.Add tidak balapan dengan Close
	closed  bool
	pending chan struct{}
	running chan struct{}
}

// NewQueue membuat Queue di atas s.
func NewQueue(s Sender, log zerolog.Logger) *Queue {
	return &Queue{Sender: s, log: log, pending: make(chan struct{}, maxPending), running: make(chan struct{}, maxRunning)}
}

// Go mengirim di latar belakang, lepas dari konteks request; kegagalan hanya dicatat (tanpa isi email).
func (q *Queue) Go(m Message) {
	q.Later(context.Background(), func(context.Context) (Message, bool, error) { return m, true, nil })
}

// Later menyusun lalu mengirim satu email di latar belakang, sehingga pemanggil tidak pernah menunggu.
// build menerima nilai dari parent tanpa pembatalannya; ok=false = tidak ada yang dikirim. Bila antrean penuh
// atau sudah ditutup, pekerjaan dibuang dan dicatat.
func (q *Queue) Later(parent context.Context, build func(context.Context) (m Message, ok bool, err error)) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if q.closed {
		q.log.Warn().Msg("antrean email ditutup, pekerjaan dibuang")
		return
	}
	select {
	case q.pending <- struct{}{}:
	default:
		q.log.Warn().Msg("antrean email penuh, pekerjaan dibuang")
		return
	}
	q.wg.Add(1)
	go q.run(context.WithoutCancel(parent), build)
}

func (q *Queue) run(parent context.Context, build func(context.Context) (Message, bool, error)) {
	defer q.wg.Done()
	defer func() { <-q.pending }()
	q.running <- struct{}{}
	defer func() { <-q.running }()
	// Di luar jangkauan middleware recover: panic di sini tidak boleh mematikan server.
	defer func() {
		if p := recover(); p != nil {
			q.log.Error().Interface("panic", p).Msg("kirim email gagal")
		}
	}()

	ctx, cancel := context.WithTimeout(parent, buildTimeout)
	defer cancel()
	m, ok, err := build(ctx)
	if err != nil {
		q.log.Error().Err(err).Msg("susun email gagal")
		return
	}
	if !ok {
		return
	}
	sctx, scancel := context.WithTimeout(parent, timeout)
	defer scancel()
	if err := q.Sender.Send(sctx, m); err != nil {
		q.log.Error().Err(err).Str("subject", m.Subject).Msg("kirim email gagal")
	}
}

// Wait menunggu pekerjaan yang sudah diterima tanpa menutup antrean (dipakai tes). Jangan dipanggil bersamaan
// dengan Go/Later; untuk itu pakai Close.
func (q *Queue) Wait() { q.wg.Wait() }

// Close menolak pekerjaan baru lalu menunggu yang sudah diterima (dipakai saat shutdown).
func (q *Queue) Close() {
	q.mu.Lock()
	q.closed = true
	q.mu.Unlock()
	q.wg.Wait()
}
