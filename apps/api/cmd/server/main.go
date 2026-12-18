// Command server menjalankan API Takmirin.
package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata" // zona waktu tertanam agar validasi timezone tidak bergantung OS

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/app/server"
	"github.com/takmirin/api/internal/config"
	"github.com/takmirin/api/internal/modules/donors"
	"github.com/takmirin/api/internal/modules/schedule"
	"github.com/takmirin/api/internal/platform/push"
	"github.com/takmirin/api/internal/platform/worker"
	"github.com/takmirin/api/internal/spec"
)

// version diisi lewat -ldflags "-X main.version=<git sha>".
var version = "dev"

func main() {
	log := zerolog.New(os.Stdout).With().Timestamp().Logger()
	if err := run(log); err != nil {
		log.Fatal().Err(err).Msg("server berhenti dengan error")
	}
}

func run(log zerolog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	cfg.Version = version

	doc, err := spec.Load()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	d, err := app.NewDeps(cfg, pool, log, doc)
	if err != nil {
		return err
	}
	handler, err := server.NewRouter(d)
	if err != nil {
		return err
	}

	sender, err := push.Default(cfg, log)
	if err != nil {
		return err
	}
	dispatcher := push.NewDispatcher(d.Q, sender, log)
	dispatcher.Install()
	defer dispatcher.Wait()
	if os.Getenv("WORKER_ENABLED") != "false" {
		runner := worker.New(pool, log)
		runner.Register(schedule.H1Job(d))
		runner.Register(donors.PlansJob(d))
		go runner.Start(ctx)
	}

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}

	errc := make(chan error, 1)
	go func() {
		log.Info().Str("addr", cfg.Addr).Str("version", cfg.Version).Msg("api siap")
		errc <- srv.ListenAndServe()
	}()

	select {
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
		log.Info().Msg("shutdown")
		sctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		return srv.Shutdown(sctx)
	}
	return nil
}
