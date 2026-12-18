package lettersin

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	db "github.com/takmirin/api/internal/db/gen"
)

// repository membungkus query sqlc modul lettersin (semua terikat org_id).
type repository struct{ q *db.Queries }

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func pgDatePtr(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	return pgDate(*t)
}

// attachments memuat lampiran (berkas aktif) per surat.
func (r repository) attachments(ctx context.Context, orgID uuid.UUID, letterIDs []uuid.UUID) (map[uuid.UUID][]db.File, error) {
	out := map[uuid.UUID][]db.File{}
	if len(letterIDs) == 0 {
		return out, nil
	}
	rows, err := r.q.ListLetterInAttachments(ctx, db.ListLetterInAttachmentsParams{OrgID: orgID, LetterIds: letterIDs})
	if err != nil {
		return nil, err
	}
	for _, a := range rows {
		out[a.LetterInID] = append(out[a.LetterInID], db.File{ID: a.ID, OrgID: a.OrgID, StorageKey: a.StorageKey,
			OriginalName: a.OriginalName, MimeType: a.MimeType, SizeBytes: a.SizeBytes, Sha256: a.Sha256,
			Purpose: a.Purpose, IsPublic: a.IsPublic, CreatedBy: a.CreatedBy, CreatedAt: a.CreatedAt, DeletedAt: a.DeletedAt})
	}
	return out, nil
}
