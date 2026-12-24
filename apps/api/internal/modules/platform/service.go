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

// Organizations mendaftar semua organisasi aktif, terbaru dulu.
func (s *Service) Organizations(ctx context.Context) ([]api.PlatformOrganizationSummary, error) {
	rows, err := s.q.ListPlatformOrganizations(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]api.PlatformOrganizationSummary, 0, len(rows))
	for _, o := range rows {
		out = append(out, api.PlatformOrganizationSummary{
			Id: o.ID, Slug: o.Slug, Name: o.Name, Kind: api.PlatformOrganizationSummaryKind(o.Kind),
			CreatedAt: o.CreatedAt, UserCount: int(o.UserCount),
		})
	}
	return out, nil
}

// Users mendaftar pengguna satu organisasi tanpa data kata sandi.
func (s *Service) Users(ctx context.Context, slug string) ([]api.PlatformUser, error) {
	o, err := s.Organization(ctx, slug)
	if err != nil {
		return nil, err
	}
	rows, err := s.q.ListPlatformUsers(ctx, o.Id)
	if err != nil {
		return nil, err
	}
	out := make([]api.PlatformUser, 0, len(rows))
	for _, u := range rows {
		out = append(out, api.PlatformUser{
			Id: u.ID, FullName: u.FullName, Email: u.Email, Role: u.Role,
			IsActive: u.IsActive, LastLoginAt: u.LastLoginAt, CreatedAt: u.CreatedAt,
		})
	}
	return out, nil
}
