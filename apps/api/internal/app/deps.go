// Package app berisi dependensi bersama yang di-inject ke modul.
package app

import (
	"github.com/getkin/kin-openapi/openapi3"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog"

	"github.com/takmirin/api/internal/config"
	db "github.com/takmirin/api/internal/db/gen"
)

// Deps dipegang satu kali di main dan diteruskan ke setiap Module.Register.
type Deps struct {
	Cfg  config.Config
	Pool *pgxpool.Pool
	Q    *db.Queries
	Log  zerolog.Logger
	Spec *openapi3.T
	// 04 menambah di sini: Auth, Storage, PDF, Audit, dst.
}
