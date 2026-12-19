// Package migrate menjalankan migrasi SQL (golang-migrate, sumber berkas) dari dalam binary server.
// Tabel versi `schema_migrations` sama dengan `make migrate` (dev) sehingga keduanya dapat dipakai bergantian.
package migrate

import (
	"errors"
	"fmt"
	"strings"

	gm "github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/pgx/v5" // driver pgx5://
	_ "github.com/golang-migrate/migrate/v4/source/file"     // sumber file://
)

// Up menerapkan semua migrasi yang belum jalan dari dir; "tidak ada perubahan" bukan error.
func Up(dir, databaseURL string) error {
	u := databaseURL
	for _, p := range []string{"postgresql://", "postgres://"} {
		if strings.HasPrefix(u, p) {
			u = "pgx5://" + strings.TrimPrefix(u, p)
			break
		}
	}
	m, err := gm.New("file://"+dir, u)
	if err != nil {
		return fmt.Errorf("migrate: %w", err)
	}
	defer func() { _, _ = m.Close() }()
	if err := m.Up(); err != nil && !errors.Is(err, gm.ErrNoChange) {
		return fmt.Errorf("migrate: %w", err)
	}
	return nil
}
