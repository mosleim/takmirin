// Package app berisi dependensi bersama yang di-inject ke modul.
package app

import (
	"context"
	"fmt"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog"

	"github.com/takmirin/api/internal/config"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/mail"
	pmodules "github.com/takmirin/api/internal/platform/modules"
	"github.com/takmirin/api/internal/platform/pdf"
	"github.com/takmirin/api/internal/platform/storage"
)

// Deps dipegang satu kali di main dan diteruskan ke setiap Module.Register.
type Deps struct {
	Cfg     config.Config
	Pool    *pgxpool.Pool
	Q       *db.Queries
	Log     zerolog.Logger
	Spec    *openapi3.T
	Auth    *auth.Manager
	Storage storage.Store
	PDF     *pdf.Renderer
	Modules *pmodules.Checker
	// Mail nil bila email keluar tidak disetel (Cfg.MailEnabled false).
	Mail *mail.Queue
}

// NewDeps merakit Deps lengkap dari konfigurasi, pool, dan spec.
func NewDeps(cfg config.Config, pool *pgxpool.Pool, log zerolog.Logger, spec *openapi3.T) (*Deps, error) {
	store, err := storage.NewDisk(cfg.StorageDir)
	if err != nil {
		return nil, fmt.Errorf("storage: %w", err)
	}
	q := db.New(pool)
	d := &Deps{
		Cfg: cfg, Pool: pool, Q: q, Log: log, Spec: spec,
		Auth:    auth.NewManager(cfg.JWTSecret, cfg.CookieSecure),
		Storage: store,
		PDF:     pdf.New(cfg.ChromeBin),
		Modules: pmodules.NewChecker(q),
	}
	if cfg.MailEnabled() {
		var sender mail.Sender = mail.NewResend(cfg.ResendAPIKey, cfg.MailFrom, "")
		if cfg.AppEnv == "dev" && cfg.ResendAPIKey == "log" {
			sender = mail.LogSender{Log: log}
		}
		d.Mail = mail.NewQueue(sender, log)
	}
	return d, nil
}

// Tx menjalankan fn dalam satu transaksi; commit bila nil, rollback bila error/panic.
// q sudah terikat ke tx. Setiap tulis domain WAJIB memanggil audit.Record(ctx, tx, ...) di dalam fn.
func (d *Deps) Tx(ctx context.Context, fn func(tx pgx.Tx, q *db.Queries) error) error {
	tx, err := d.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(tx, d.Q.WithTx(tx)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
