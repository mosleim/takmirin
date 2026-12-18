package documents

import (
	"context"
	"sync"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
)

// Document adalah baris dokumen (tabel documents).
type Document = db.Document

// CreateForLetterOutInput data untuk membuat dokumen dari surat keluar (dipakai modul lettersout).
type CreateForLetterOutInput struct {
	OrgID       uuid.UUID
	CreatedBy   uuid.UUID
	LetterOutID uuid.UUID
	Title       string
	FileID      uuid.UUID   // berkas PDF yang sudah ada (files.id)
	SignerIDs   []uuid.UUID // urut berjenjang, 1..6 user aktif ber-documents:sign
}

// Service adalah API Go modul documents untuk modul lain. Semua metode memakai tx pemanggil.
type Service interface {
	// CreateForLetterOut membuat dokumen kind=letter_out dari PDF yang ada; langsung status signing + terkunci.
	CreateForLetterOut(ctx context.Context, tx pgx.Tx, in CreateForLetterOutInput) (Document, error)
	// Cancel menolak dokumen (status declined + alasan) untuk void surat; TIDAK memanggil hook.
	Cancel(ctx context.Context, tx pgx.Tx, docID uuid.UUID, reason string) error
}

// NewService membuat Service untuk dipakai modul lain.
func NewService(d *app.Deps) Service { return newService(d) }

// Hook dipanggil dalam transaksi yang sama dengan perubahan status dokumen. Error membatalkan seluruh transaksi.
type Hook func(ctx context.Context, tx pgx.Tx, doc Document) error

var (
	hookMu     sync.RWMutex
	completion []Hook
	declined   []Hook
)

// RegisterCompletionHook mendaftarkan hook yang dipanggil saat penandatangan terakhir selesai.
func RegisterCompletionHook(h func(ctx context.Context, tx pgx.Tx, doc Document) error) {
	hookMu.Lock()
	defer hookMu.Unlock()
	completion = append(completion, h)
}

// RegisterDeclinedHook mendaftarkan hook yang dipanggil saat seorang penandatangan menolak.
func RegisterDeclinedHook(h func(ctx context.Context, tx pgx.Tx, doc Document) error) {
	hookMu.Lock()
	defer hookMu.Unlock()
	declined = append(declined, h)
}

func runHooks(ctx context.Context, tx pgx.Tx, list *[]Hook, doc Document) error {
	hookMu.RLock()
	hs := append([]Hook(nil), *list...)
	hookMu.RUnlock()
	for _, h := range hs {
		if err := h(ctx, tx, doc); err != nil {
			return err
		}
	}
	return nil
}
