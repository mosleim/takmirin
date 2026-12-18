package structure

import (
	"github.com/jackc/pgx/v5/pgtype"
	openapi_types "github.com/oapi-codegen/runtime/types"

	db "github.com/takmirin/api/internal/db/gen"
)

// repository membungkus query sqlc modul structure (semua terikat org_id); dipakai dengan Queries milik tx.
type repository struct{ *db.Queries }

func pgDate(d openapi_types.Date) pgtype.Date { return pgtype.Date{Time: d.Time, Valid: true} }

func pgDatePtr(d *openapi_types.Date) pgtype.Date {
	if d == nil {
		return pgtype.Date{}
	}
	return pgDate(*d)
}

func apiDate(d pgtype.Date) openapi_types.Date { return openapi_types.Date{Time: d.Time} }

func apiDatePtr(d pgtype.Date) *openapi_types.Date {
	if !d.Valid {
		return nil
	}
	v := apiDate(d)
	return &v
}

func dateString(d pgtype.Date) *string {
	if !d.Valid {
		return nil
	}
	s := d.Time.Format("2006-01-02")
	return &s
}
