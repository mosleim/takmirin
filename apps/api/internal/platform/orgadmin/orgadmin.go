// Package orgadmin memuat tindakan pengelola server atas organisasi (dipakai subperintah `server org`).
package orgadmin

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/audit"
)

// List mengembalikan organisasi yang masih aktif, urut dari yang paling lama dibuat.
func List(ctx context.Context, q *db.Queries) ([]db.Organization, error) {
	return q.ListActiveOrganizations(ctx)
}

// Disable menonaktifkan organisasi (deleted_at) dan mencatat audit dalam satu transaksi. Datanya tidak dihapus.
func Disable(ctx context.Context, pool *pgxpool.Pool, slug string) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		id, err := db.New(tx).DisableOrganization(ctx, slug)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("organisasi %q tidak ditemukan atau sudah nonaktif", slug)
		}
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, OrgID: id, EntityType: "organization", EntityID: id,
			Summary: "Organisasi dinonaktifkan oleh pengelola server"})
	})
}
