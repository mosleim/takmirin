package members

import (
	"github.com/jackc/pgx/v5/pgtype"
	openapi_types "github.com/oapi-codegen/runtime/types"

	db "github.com/takmirin/api/internal/db/gen"
)

// repository membungkus query sqlc modul members (semua terikat org_id); dipakai dengan Queries milik tx.
type repository struct{ *db.Queries }

func apiDatePtr(d pgtype.Date) *openapi_types.Date {
	if !d.Valid {
		return nil
	}
	return &openapi_types.Date{Time: d.Time}
}

func dateString(d pgtype.Date) *string {
	if !d.Valid {
		return nil
	}
	s := d.Time.Format("2006-01-02")
	return &s
}
