// Command server menjalankan API Takmirin.
package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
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
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/donors"
	"github.com/takmirin/api/internal/modules/schedule"
	"github.com/takmirin/api/internal/modules/signup"
	"github.com/takmirin/api/internal/platform/bootstrap"
	"github.com/takmirin/api/internal/platform/migrate"
	"github.com/takmirin/api/internal/platform/orgadmin"
	"github.com/takmirin/api/internal/platform/push"
	"github.com/takmirin/api/internal/platform/webui"
	"github.com/takmirin/api/internal/platform/worker"
	"github.com/takmirin/api/internal/spec"
)

// version diisi lewat -ldflags "-X main.version=<git sha>".
var version = "dev"

// Subcommand: (kosong)/serve = jalankan server; migrate = terapkan migrasi; bootstrap = buat org + super_admin
// pertama (hanya bila belum ada pengguna); healthcheck = untuk HEALTHCHECK Docker; org list / org disable <slug> =
// tindakan pengelola atas organisasi (hanya butuh DATABASE_URL).
func main() {
	log := zerolog.New(os.Stdout).With().Timestamp().Logger()
	cmd := "serve"
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}
	var err error
	switch cmd {
	case "serve":
		err = run(log)
	case "migrate":
		err = runMigrate(log)
	case "bootstrap":
		err = runBootstrap(log)
	case "healthcheck":
		err = runHealthcheck()
	case "org":
		err = runOrg(os.Args[2:], os.Stdout)
	default:
		err = fmt.Errorf("subcommand tidak dikenal %q (serve|migrate|bootstrap|healthcheck|org)", cmd)
	}
	if err != nil {
		log.Fatal().Err(err).Str("cmd", cmd).Msg("berhenti dengan error")
	}
}

func migrationsDir() string {
	if v := os.Getenv("MIGRATIONS_DIR"); v != "" {
		return v
	}
	return "/app/migrations"
}

func runMigrate(log zerolog.Logger) error {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL wajib diisi")
	}
	if err := migrate.Up(migrationsDir(), url); err != nil {
		return err
	}
	log.Info().Msg("migrasi selesai")
	return nil
}

// runBootstrap membaca BOOTSTRAP_* dari env; sandi tidak dicatat. No-op bila sudah ada pengguna.
func runBootstrap(log zerolog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	pool, err := pgxpool.New(context.Background(), cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	created, err := bootstrap.Run(context.Background(), pool, bootstrap.Params{
		OrgName:  os.Getenv("BOOTSTRAP_ORG_NAME"),
		OrgSlug:  cfg.DefaultOrgSlug,
		OrgKind:  os.Getenv("BOOTSTRAP_ORG_KIND"),
		Email:    os.Getenv("BOOTSTRAP_ADMIN_EMAIL"),
		FullName: os.Getenv("BOOTSTRAP_ADMIN_NAME"),
		Password: os.Getenv("BOOTSTRAP_ADMIN_PASSWORD"),
	})
	if err != nil {
		return err
	}
	if created {
		log.Info().Msg("bootstrap selesai: organisasi dan super_admin pertama dibuat; ganti sandi setelah login")
	} else {
		log.Info().Msg("bootstrap dilewati: sudah ada pengguna")
	}
	return nil
}

func runOrg(args []string, out io.Writer) error {
	const usage = "pakai: server org list | server org disable <slug>"
	list := len(args) == 1 && args[0] == "list"
	if !list && (len(args) != 2 || args[0] != "disable") {
		return errors.New(usage)
	}
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL wajib diisi")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	if !list {
		if err := orgadmin.Disable(ctx, pool, args[1]); err != nil {
			return err
		}
		_, err = fmt.Fprintf(out, "organisasi %q dinonaktifkan\n", args[1])
		return err
	}
	orgs, err := orgadmin.List(ctx, db.New(pool))
	if err != nil {
		return err
	}
	return orgadmin.WriteTable(out, orgs)
}

func runHealthcheck() error {
	addr := os.Getenv("HTTP_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	_, port, err := net.SplitHostPort(addr)
	if err != nil {
		return err
	}
	c := http.Client{Timeout: 4 * time.Second}
	resp, err := c.Get("http://127.0.0.1:" + port + "/api/v1/health")
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("health status %d", resp.StatusCode)
	}
	return nil
}

func run(log zerolog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	cfg.Version = version
	for _, w := range cfg.Warnings() {
		log.Warn().Msg(w)
	}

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

	if os.Getenv("AUTO_MIGRATE") == "true" {
		if err := migrate.Up(migrationsDir(), cfg.DatabaseURL); err != nil {
			return err
		}
		log.Info().Msg("auto-migrate selesai")
	}

	d, err := app.NewDeps(cfg, pool, log, doc)
	if err != nil {
		return err
	}
	if d.Mail != nil {
		defer d.Mail.Close()
	}
	handler, err := server.NewRouter(d)
	if err != nil {
		return err
	}
	if dir := os.Getenv("WEB_DIR"); dir != "" { // image tunggal: API + aset web; dev memakai Vite sehingga kosong
		handler = webui.Mux(handler, dir)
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
		if cfg.SignupEnabled() {
			runner.Register(signup.CleanupJob(d))
		}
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
