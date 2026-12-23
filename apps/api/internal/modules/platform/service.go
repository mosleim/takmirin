package platform

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/platform/api"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Service membaca metadata organisasi.
type Service struct{ q *db.Queries }

// NewService membuat service platform.
func NewService(d *app.Deps) *Service { return &Service{q: d.Q} }

// Organization mencari organisasi aktif menurut slug.
func (s *Service) Organization(ctx context.Context, slug string) (api.PlatformOrganization, error) {
	o, err := s.q.GetOrganizationBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return api.PlatformOrganization{}, httpx.NotFound("Organisasi tidak ditemukan")
	}
	if err != nil {
		return api.PlatformOrganization{}, err
	}
	return api.PlatformOrganization{
		Id: o.ID, Slug: o.Slug, Name: o.Name, Kind: api.PlatformOrganizationKind(o.Kind), CreatedAt: o.CreatedAt,
	}, nil
}
