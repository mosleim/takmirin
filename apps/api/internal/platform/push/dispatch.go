package push

import (
	"context"
	"net/http"
	"net/url"
	"sync"
	"time"

	"github.com/rs/zerolog"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/notify"
)

const (
	sendTimeout    = 5 * time.Second
	maxConcurrent  = 16 // dispatch bersamaan (seluruh proses)
	commitPolls    = 15
	commitInterval = 200 * time.Millisecond
)

// Dispatcher mengirim push untuk setiap notifikasi baru ke seluruh langganan aktif user penerima.
type Dispatcher struct {
	q      *db.Queries
	sender Sender
	log    zerolog.Logger
	sem    chan struct{}
	wg     sync.WaitGroup
	// Sleep dapat disuntikkan oleh tes (default time.Sleep).
	Sleep func(time.Duration)
}

// NewDispatcher membuat Dispatcher.
func NewDispatcher(q *db.Queries, sender Sender, log zerolog.Logger) *Dispatcher {
	return &Dispatcher{q: q, sender: sender, log: log, sem: make(chan struct{}, maxConcurrent), Sleep: time.Sleep}
}

// Install memasang dispatcher ke notify.OnCreate.
func (d *Dispatcher) Install() { notify.OnCreate = d.OnCreate }

// OnCreate dipanggil notify.Create di dalam transaksi; tidak memblokir. Pengiriman berjalan di goroutine
// dan baru dilakukan setelah barisnya terlihat (commit); bila tidak pernah terlihat (rollback) push dibatalkan.
func (d *Dispatcher) OnCreate(ctx context.Context, n notify.Notification) {
	ctx = context.WithoutCancel(ctx)
	d.wg.Add(1)
	go func() {
		defer d.wg.Done()
		d.sem <- struct{}{}
		defer func() { <-d.sem }()
		d.Dispatch(ctx, n)
	}()
}

// Wait menunggu semua dispatch yang sedang berjalan (untuk tes dan shutdown).
func (d *Dispatcher) Wait() { d.wg.Wait() }

// Dispatch (sinkron) mengirim push untuk n. Status 404/410 dari push service menghapus langganan (soft delete).
func (d *Dispatcher) Dispatch(ctx context.Context, n notify.Notification) {
	if !d.committed(ctx, n) {
		return
	}
	subs, err := d.q.ListActivePushSubscriptions(ctx, db.ListActivePushSubscriptionsParams{OrgID: n.OrgID, UserID: n.UserID})
	if err != nil {
		d.log.Error().Err(err).Msg("push: daftar langganan gagal")
		return
	}
	var wg sync.WaitGroup
	for _, s := range subs {
		wg.Add(1)
		go func(s db.PushSubscription) {
			defer wg.Done()
			sctx, cancel := context.WithTimeout(ctx, sendTimeout)
			defer cancel()
			status, err := d.sender.Send(sctx, Subscription{Endpoint: s.Endpoint, P256dh: s.P256dh, Auth: s.Auth},
				Payload{Title: n.Title, Body: n.Body, URL: n.Link})
			switch {
			case status == http.StatusNotFound || status == http.StatusGone:
				if err := d.q.SoftDeletePushSubscription(ctx, db.SoftDeletePushSubscriptionParams{OrgID: n.OrgID, ID: s.ID}); err != nil {
					d.log.Error().Err(err).Msg("push: hapus langganan kedaluwarsa gagal")
				}
			case err != nil:
				d.log.Warn().Err(err).Str("endpoint_host", hostOf(s.Endpoint)).Msg("push: kirim gagal")
			}
		}(s)
	}
	wg.Wait()
}

func (d *Dispatcher) committed(ctx context.Context, n notify.Notification) bool {
	for i := 0; i < commitPolls; i++ {
		ok, err := d.q.NotificationExists(ctx, db.NotificationExistsParams{OrgID: n.OrgID, ID: n.ID})
		if err == nil && ok {
			return true
		}
		if ctx.Err() != nil {
			return false
		}
		d.Sleep(commitInterval)
	}
	return false
}

func hostOf(endpoint string) string {
	if u, err := url.Parse(endpoint); err == nil {
		return u.Host
	}
	return ""
}
