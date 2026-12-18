// Package notify membuat notifikasi in-app. Pengiriman push dipasang tugas 11 lewat hook OnCreate.
package notify

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Notification isi satu notifikasi untuk satu user.
type Notification struct {
	ID     uuid.UUID // diisi Create (RETURNING id) sebelum OnCreate dipanggil
	OrgID  uuid.UUID
	UserID uuid.UUID
	Type   string
	Title  string
	Body   string
	Link   string // kosong -> NULL
}

// OnCreate dipanggil setelah baris notifikasi disisipkan (di dalam transaksi pemanggil; implementasi
// push harus non-blocking dan tidak boleh mengirim sebelum commit). Diisi oleh tugas 11.
var OnCreate func(ctx context.Context, n Notification)

// Create menyisipkan notifikasi memakai tx pemanggil.
func Create(ctx context.Context, tx pgx.Tx, n Notification) error {
	var link *string
	if n.Link != "" {
		link = &n.Link
	}
	err := tx.QueryRow(ctx, `INSERT INTO notifications (org_id, user_id, type, title, body, link) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		n.OrgID, n.UserID, n.Type, n.Title, n.Body, link).Scan(&n.ID)
	if err != nil {
		return fmt.Errorf("notify: insert: %w", err)
	}
	if OnCreate != nil {
		OnCreate(ctx, n)
	}
	return nil
}
