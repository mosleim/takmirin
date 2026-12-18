// Package worker menjalankan job periodik di proses api. Satu goroutine ticker per job; sebelum menjalankan
// job diambil pg_try_advisory_lock pada koneksi khusus sehingga hanya satu instance api yang mengeksekusinya.
package worker

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog"
)

// Job satu pekerjaan periodik. Run harus idempoten (boleh dipanggil ulang kapan saja).
type Job struct {
	Name  string
	Every time.Duration
	Run   func(ctx context.Context, now time.Time) error
}

// Runner menjalankan kumpulan Job.
type Runner struct {
	pool *pgxpool.Pool
	log  zerolog.Logger
	// Now sumber waktu (default time.Now); tes menyuntikkan jam palsu.
	Now func() time.Time

	mu   sync.Mutex
	jobs []Job
}

// New membuat Runner.
func New(pool *pgxpool.Pool, log zerolog.Logger) *Runner {
	return &Runner{pool: pool, log: log, Now: time.Now}
}

// Register menambahkan job. Panggil sebelum Start.
func (r *Runner) Register(j Job) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.jobs = append(r.jobs, j)
}

// Start menjalankan satu goroutine ticker per job sampai ctx selesai, lalu menunggu semuanya berhenti.
// Job pertama dijalankan segera, lalu tiap Every.
func (r *Runner) Start(ctx context.Context) {
	r.mu.Lock()
	jobs := append([]Job(nil), r.jobs...)
	r.mu.Unlock()
	var wg sync.WaitGroup
	for _, j := range jobs {
		wg.Add(1)
		go func(j Job) {
			defer wg.Done()
			r.loop(ctx, j)
		}(j)
	}
	wg.Wait()
}

func (r *Runner) loop(ctx context.Context, j Job) {
	_, _ = r.RunOnce(ctx, j)
	t := time.NewTicker(j.Every)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			_, _ = r.RunOnce(ctx, j)
		}
	}
}

// RunOnce mengeksekusi job satu kali bila advisory lock berhasil diambil. ran=false bila instance lain
// sedang menjalankannya. Panic ditangkap dan dikembalikan sebagai error; hasil dicatat di log.
func (r *Runner) RunOnce(ctx context.Context, j Job) (ran bool, err error) {
	conn, err := r.pool.Acquire(ctx)
	if err != nil {
		r.log.Error().Err(err).Str("job", j.Name).Msg("worker: acquire koneksi gagal")
		return false, err
	}
	defer conn.Release()
	var got bool
	if err := conn.QueryRow(ctx, `SELECT pg_try_advisory_lock(hashtext($1))`, j.Name).Scan(&got); err != nil {
		r.log.Error().Err(err).Str("job", j.Name).Msg("worker: ambil lock gagal")
		return false, err
	}
	if !got {
		return false, nil
	}
	defer func() {
		// konteks bisa sudah dibatalkan saat shutdown; lepas lock dengan konteks sendiri.
		uctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, uerr := conn.Exec(uctx, `SELECT pg_advisory_unlock(hashtext($1))`, j.Name); uerr != nil {
			// koneksi dengan lock yang tak terlepas tidak boleh kembali ke pool
			conn.Conn().Close(uctx) //nolint:errcheck
		}
	}()

	start := r.Now()
	began := time.Now()
	func() {
		defer func() {
			if p := recover(); p != nil {
				err = fmt.Errorf("panic: %v", p)
			}
		}()
		err = j.Run(ctx, start)
	}()
	ev := r.log.Info()
	if err != nil {
		ev = r.log.Error().Err(err)
	}
	ev.Str("job", j.Name).Dur("duration", time.Since(began)).Msg("worker: job selesai")
	return true, err
}
