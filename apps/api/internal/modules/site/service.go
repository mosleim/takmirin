package site

import (
	"context"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/site/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/tenant"
)

const maxContentRunes = 50000

var (
	slugRe        = regexp.MustCompile(`^[a-z0-9-]{2,60}$`)
	reservedSlugs = []string{"jadwal", "kajian", "laporan-kas", "struktur", "verifikasi"}
	sortAllowlist = map[string]bool{"": true, "title": true, "-title": true, "slug": true, "-slug": true, "created_at": true, "-created_at": true}
)

// Service aturan bisnis situs.
type Service struct{ d *app.Deps }

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d} }

func toPage(p db.PublicPage) api.PublicPage {
	return api.PublicPage{ContentMd: p.ContentMd, CreatedAt: p.CreatedAt, CreatedBy: p.CreatedBy, Id: p.ID, IsPublished: p.IsPublished,
		PublishedAt: p.PublishedAt, ShowInNav: p.ShowInNav, Slug: p.Slug, SortOrder: int(p.SortOrder), Title: p.Title, UpdatedAt: p.UpdatedAt}
}

func pageView(p db.PublicPage) map[string]any {
	return map[string]any{"slug": p.Slug, "title": p.Title, "is_published": p.IsPublished, "show_in_nav": p.ShowInNav, "sort_order": p.SortOrder}
}

func validateSlug(s string) error {
	if !slugRe.MatchString(s) {
		return httpx.Validation("Slug tidak valid", httpx.FieldError{Field: "slug", Message: "Gunakan 2-60 karakter a-z, 0-9, atau tanda hubung"})
	}
	if slices.Contains(reservedSlugs, s) {
		return httpx.Validation("Slug dicadangkan", httpx.FieldError{Field: "slug", Message: "Slug ini dicadangkan sistem"})
	}
	return nil
}

func validateContent(s string) error {
	if utf8.RuneCountInString(s) > maxContentRunes {
		return httpx.Validation("Isi terlalu panjang", httpx.FieldError{Field: "content_md", Message: "Maksimal 50.000 karakter"})
	}
	return nil
}

func validateTitle(s string) (string, error) {
	t := strings.TrimSpace(s)
	if t == "" {
		return "", httpx.Validation("Judul wajib diisi", httpx.FieldError{Field: "title", Message: "Wajib diisi"})
	}
	return t, nil
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// List halaman org (admin).
func (s *Service) List(ctx context.Context, orgID uuid.UUID, p api.ListPagesParams, page, limit int) ([]api.PublicPage, int64, error) {
	sort := ""
	if p.Sort != nil {
		sort = *p.Sort
		if !sortAllowlist[sort] {
			return nil, 0, httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan title, slug, atau created_at"})
		}
	}
	var q *string
	if p.Q != nil && strings.TrimSpace(*p.Q) != "" {
		e := escapeLike(strings.TrimSpace(*p.Q))
		q = &e
	}
	total, err := s.d.Q.CountPages(ctx, db.CountPagesParams{OrgID: orgID, Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListPages(ctx, db.ListPagesParams{OrgID: orgID, Q: q, Sort: sort, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, 0, err
	}
	out := make([]api.PublicPage, len(rows))
	for i, r := range rows {
		out[i] = toPage(r)
	}
	return out, total, nil
}

// Get satu halaman (admin).
func (s *Service) Get(ctx context.Context, orgID, id uuid.UUID) (api.PublicPage, error) {
	p, err := s.d.Q.GetPage(ctx, db.GetPageParams{OrgID: orgID, ID: id})
	return toPage(p), err
}

// Create membuat halaman.
func (s *Service) Create(ctx context.Context, c pauth.Claims, req api.CreatePageRequest) (api.PublicPage, error) {
	if err := validateSlug(req.Slug); err != nil {
		return api.PublicPage{}, err
	}
	title, err := validateTitle(req.Title)
	if err != nil {
		return api.PublicPage{}, err
	}
	if err := validateContent(req.ContentMd); err != nil {
		return api.PublicPage{}, err
	}
	params := db.CreatePageParams{OrgID: c.OrgID, Slug: req.Slug, Title: title, ContentMd: req.ContentMd, CreatedBy: &c.UserID}
	if req.IsPublished != nil {
		params.IsPublished = *req.IsPublished
	}
	if req.ShowInNav != nil {
		params.ShowInNav = *req.ShowInNav
	}
	if req.SortOrder != nil {
		v := int32(*req.SortOrder)
		params.SortOrder = &v
	}
	var out db.PublicPage
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		var err error
		out, err = q.CreatePage(ctx, params)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "public_page", EntityID: out.ID,
			Summary: "Membuat halaman " + out.Title, Changes: pageView(out)})
	})
	return toPage(out), err
}

// Update mengubah halaman.
func (s *Service) Update(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdatePageRequest) (api.PublicPage, error) {
	p := db.UpdatePageParams{OrgID: c.OrgID, ID: id, Slug: req.Slug, ContentMd: req.ContentMd, IsPublished: req.IsPublished, ShowInNav: req.ShowInNav}
	if req.Slug != nil {
		if err := validateSlug(*req.Slug); err != nil {
			return api.PublicPage{}, err
		}
	}
	if req.Title != nil {
		t, err := validateTitle(*req.Title)
		if err != nil {
			return api.PublicPage{}, err
		}
		p.Title = &t
	}
	if req.ContentMd != nil {
		if err := validateContent(*req.ContentMd); err != nil {
			return api.PublicPage{}, err
		}
	}
	if req.SortOrder != nil {
		v := int32(*req.SortOrder)
		p.SortOrder = &v
	}
	var out db.PublicPage
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		old, err := q.GetPageForUpdate(ctx, db.GetPageForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		out, err = q.UpdatePage(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "public_page", EntityID: id,
			Summary: "Mengubah halaman " + out.Title, Changes: audit.Diff(pageView(old), pageView(out))})
	})
	return toPage(out), err
}

// Delete soft delete halaman.
func (s *Service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		old, err := q.GetPageForUpdate(ctx, db.GetPageForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if _, err := q.SoftDeletePage(ctx, db.SoftDeletePageParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "public_page", EntityID: id,
			Summary: "Menghapus halaman " + old.Title, Changes: pageView(old)})
	})
}

func (s *Service) publicOrg(ctx context.Context, slug string) (db.GetPublicOrgBySlugRow, error) {
	o, err := s.d.Q.GetPublicOrgBySlug(ctx, slug)
	if err == pgx.ErrNoRows {
		return o, httpx.NotFound("Situs tidak ditemukan")
	}
	return o, err
}

func ptrNonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// DefaultSite slug org host (mode subdomain) atau DEFAULT_ORG_SLUG; org tak ada atau situs publik mati -> 404.
func (s *Service) DefaultSite(ctx context.Context) (api.PublicDefaultSite, error) {
	slug, err := tenant.Slug(ctx, s.d.Cfg)
	if err != nil {
		return api.PublicDefaultSite{}, err
	}
	o, err := s.publicOrg(ctx, slug)
	return api.PublicDefaultSite{OrgSlug: o.Slug}, err
}

// PublicSite profil, navigasi, modul aktif, dan halaman terbit.
func (s *Service) PublicSite(ctx context.Context, orgSlug string) (api.PublicSite, error) {
	o, err := s.publicOrg(ctx, orgSlug)
	if err != nil {
		return api.PublicSite{}, err
	}
	pages, err := s.d.Q.ListPublishedPages(ctx, o.ID)
	if err != nil {
		return api.PublicSite{}, err
	}
	var logo *string
	if o.LogoFileID != nil {
		u := "/api/v1/public/files/" + o.LogoFileID.String()
		logo = &u
	}
	masjid := slices.Contains(o.EnabledModules, "masjid")
	nav := []api.PublicNavItem{{Slug: "", Title: "Beranda"}}
	list := make([]api.PublicNavItem, 0, len(pages))
	for _, p := range pages {
		list = append(list, api.PublicNavItem{Slug: p.Slug, Title: p.Title})
		if p.ShowInNav {
			nav = append(nav, api.PublicNavItem{Slug: p.Slug, Title: p.Title})
		}
	}
	nav = append(nav, api.PublicNavItem{Slug: "struktur", Title: "Struktur"})
	if masjid {
		nav = append(nav, api.PublicNavItem{Slug: "jadwal", Title: "Jadwal"}, api.PublicNavItem{Slug: "kajian", Title: "Kajian"})
		if o.MasjidCashPublic {
			nav = append(nav, api.PublicNavItem{Slug: "laporan-kas", Title: "Laporan Kas"})
		}
	}
	mods := make([]api.ModuleKey, len(o.EnabledModules))
	for i, m := range o.EnabledModules {
		mods[i] = api.ModuleKey(m)
	}
	return api.PublicSite{
		Org: api.PublicOrg{Name: o.Name, ShortName: o.ShortName, Slug: o.Slug, Kind: api.OrgKind(o.Kind), Address: ptrNonEmpty(o.Address),
			Phone: ptrNonEmpty(o.Phone), Email: ptrNonEmpty(o.Email), Website: ptrNonEmpty(o.Website), LogoUrl: logo},
		Nav: nav, EnabledModules: mods, MasjidCashPublic: o.MasjidCashPublic, Pages: list,
	}, nil
}

// PublicPage halaman terbit; draf/hapus -> 404.
func (s *Service) PublicPage(ctx context.Context, orgSlug, slug string) (api.PublicPageView, error) {
	o, err := s.publicOrg(ctx, orgSlug)
	if err != nil {
		return api.PublicPageView{}, err
	}
	p, err := s.d.Q.GetPublishedPage(ctx, db.GetPublishedPageParams{OrgID: o.ID, Slug: slug})
	if err == pgx.ErrNoRows {
		return api.PublicPageView{}, httpx.NotFound("Halaman tidak ditemukan")
	}
	return api.PublicPageView{Slug: p.Slug, Title: p.Title, ContentMd: p.ContentMd, PublishedAt: p.PublishedAt}, err
}

// PublicOrgChart bagan periode aktif: jabatan + nama pemegang saja.
func (s *Service) PublicOrgChart(ctx context.Context, orgSlug string) (api.PublicOrgChart, error) {
	o, err := s.publicOrg(ctx, orgSlug)
	if err != nil {
		return api.PublicOrgChart{}, err
	}
	out := api.PublicOrgChart{Positions: []api.PublicPosition{}}
	per, err := s.d.Q.GetActivePeriod(ctx, o.ID)
	if err == pgx.ErrNoRows {
		return out, nil
	}
	if err != nil {
		return out, err
	}
	out.PeriodName = per.Name
	poss, err := s.d.Q.ListPublicPositions(ctx, db.ListPublicPositionsParams{OrgID: o.ID, PeriodID: per.ID})
	if err != nil {
		return out, err
	}
	hs, err := s.d.Q.ListPublicHolders(ctx, db.ListPublicHoldersParams{OrgID: o.ID, PeriodID: per.ID})
	if err != nil {
		return out, err
	}
	holders := map[uuid.UUID][]api.PublicHolder{}
	for _, h := range hs {
		holders[h.PositionID] = append(holders[h.PositionID], api.PublicHolder{FullName: h.FullName, Note: h.Note})
	}
	nodes := make(map[uuid.UUID]*api.PublicPosition, len(poss))
	for _, p := range poss {
		h := holders[p.ID]
		if h == nil {
			h = []api.PublicHolder{}
		}
		nodes[p.ID] = &api.PublicPosition{Id: p.ID, Title: p.Title, SortOrder: int(p.SortOrder), Category: api.PositionCategory(p.Category), Holders: h}
	}
	// Bangun pohon; urutan poss sudah terurut. Simpul diisi anak lebih dulu, lalu disalin ke induk.
	children := map[uuid.UUID][]uuid.UUID{}
	var roots []uuid.UUID
	for _, p := range poss {
		if p.ParentID != nil && nodes[*p.ParentID] != nil {
			children[*p.ParentID] = append(children[*p.ParentID], p.ID)
		} else {
			roots = append(roots, p.ID)
		}
	}
	var build func(id uuid.UUID) api.PublicPosition
	build = func(id uuid.UUID) api.PublicPosition {
		n := *nodes[id]
		if len(children[id]) > 0 {
			kids := make([]api.PublicPosition, 0, len(children[id]))
			for _, c := range children[id] {
				kids = append(kids, build(c))
			}
			n.Children = &kids
		}
		return n
	}
	for _, id := range roots {
		out.Positions = append(out.Positions, build(id))
	}
	return out, nil
}
