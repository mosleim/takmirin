package worker_test

import (
	"context"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/worker"
)

func pool(t *testing.T) *pgxpool.Pool {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Fatal("TEST_DATABASE_URL kosong (jalankan lewat `make test-api`)")
	}
	p, err := pgxpool.New(context.Background(), url)
	require.NoError(t, err)
	t.Cleanup(p.Close)
	return p
}

func TestAdvisoryLockSingleExecution(t *testing.T) {
	p := pool(t)
	r1 := worker.New(p, zerolog.Nop())
	r2 := worker.New(p, zerolog.Nop())
	name := "tes-" + uuid.NewString()
	started, release := make(chan struct{}), make(chan struct{})
	var runs atomic.Int32
	job := worker.Job{Name: name, Every: time.Hour, Run: func(context.Context, time.Time) error {
		runs.Add(1)
		close(started)
		<-release
		return nil
	}}
	done := make(chan bool)
	go func() {
		ran, err := r1.RunOnce(context.Background(), job)
		require.NoError(t, err)
		done <- ran
	}()
	<-started
	// instance kedua tidak boleh menjalankan job selagi yang pertama berjalan
	ran, err := r2.RunOnce(context.Background(), job)
	require.NoError(t, err)
	require.False(t, ran)
	close(release)
	require.True(t, <-done)
	require.EqualValues(t, 1, runs.Load())

	// setelah lock dilepas, job dapat dijalankan lagi
	job.Run = func(context.Context, time.Time) error { runs.Add(1); return nil }
	ran, err = r2.RunOnce(context.Background(), job)
	require.NoError(t, err)
	require.True(t, ran)
	require.EqualValues(t, 2, runs.Load())
}

func TestPanicIsCaughtAndNowInjected(t *testing.T) {
	p := pool(t)
	r := worker.New(p, zerolog.Nop())
	fake := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	r.Now = func() time.Time { return fake }
	var got time.Time
	ran, err := r.RunOnce(context.Background(), worker.Job{Name: "tes-" + uuid.NewString(), Every: time.Hour,
		Run: func(_ context.Context, now time.Time) error { got = now; panic("boom") }})
	require.True(t, ran)
	require.ErrorContains(t, err, "panic: boom")
	require.Equal(t, fake, got)
}
