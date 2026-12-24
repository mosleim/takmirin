package platform

import (
	"context"
	"errors"
	"net/url"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/platform/api"
	"github.com/takmirin/api/internal/platform/audit"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Service membaca metadata organisasi dan mengatur aksesnya.
type Service struct {
	q    *db.Queries
	pool *pgxpool.Pool
}

// NewService membuat service platform.
func NewService(d *app.Deps) *Service { return &Service{q: d.Q, pool: d.Pool} }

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
			Access: api.AccessLevel(o.Access), AccessUntil: o.AccessUntil,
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

// SetAccess menyimpan status akses apa adanya. Kiriman yang tidak mengubah apa pun tidak menulis apa pun.
func (s *Service) SetAccess(ctx context.Context, slug string, in api.PlatformAccessInput) (api.PlatformAccess, error) {
	payURL := ""
	if in.PayUrl != nil {
		payURL = *in.PayUrl
	}
	if !validPayURL(payURL) {
		return api.PlatformAccess{}, httpx.Validation("Data tidak sah",
			httpx.FieldError{Field: "pay_url", Message: "harus alamat http atau https"})
	}
	out := api.PlatformAccess{Slug: slug, Access: in.Access, Until: in.Until, PayUrl: payURL}
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		cur, err := q.LockOrganizationAccess(ctx, slug)
		if errors.Is(err, pgx.ErrNoRows) {
			return httpx.NotFound("Organisasi tidak ditemukan")
		}
		if err != nil {
			return err
		}
		if cur.Access == string(in.Access) && cur.AccessPayUrl == payURL && sameTime(cur.AccessUntil, in.Until) {
			return nil
		}
		if err := q.SetOrganizationAccess(ctx, db.SetOrganizationAccessParams{
			ID: cur.ID, Access: string(in.Access), AccessUntil: in.Until, AccessPayUrl: payURL,
		}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{
			Action: audit.Update, EntityType: "organization_access", EntityID: cur.ID, OrgID: cur.ID,
			Summary: "Akses organisasi diubah pengelola layanan menjadi " + string(in.Access),
			Changes: audit.Diff(
				map[string]any{"access": cur.Access, "until": cur.AccessUntil},
				map[string]any{"access": in.Access, "until": in.Until}),
		})
	})
	if err != nil {
		return api.PlatformAccess{}, err
	}
	return out, nil
}

// validPayURL menerima kosong atau alamat http(s) lengkap; tautannya tampil kepada pengguna.
func validPayURL(v string) bool {
	if v == "" {
		return true
	}
	u, err := url.Parse(v)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != ""
}

func sameTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Equal(*b)
}
