package organization

import (
	"context"
	"encoding/json"
	"io"
	"slices"
	"strings"
	"time"
	_ "time/tzdata" // validasi timezone tidak bergantung pada tzdata OS
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/files"
	"github.com/takmirin/api/internal/modules/organization/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	pmodules "github.com/takmirin/api/internal/platform/modules"
	"github.com/takmirin/api/internal/platform/seq"
)

// Service aturan bisnis organisasi.
type Service struct {
	d     *app.Deps
	files *files.Service
}

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d, files: files.NewService(d)} }

func ptrNonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func logoURL(id *uuid.UUID) *string {
	if id == nil {
		return nil
	}
	u := "/api/v1/public/files/" + id.String()
	return &u
}

func toOrg(o db.Organization, logo *uuid.UUID) api.Organization {
	return api.Organization{
		Id: o.ID, Name: o.Name, ShortName: o.ShortName, Slug: o.Slug, Kind: api.OrgKind(o.Kind),
		Address: ptrNonEmpty(o.Address), Phone: ptrNonEmpty(o.Phone), Email: ptrNonEmpty(o.Email), Website: ptrNonEmpty(o.Website),
		LogoUrl: logoURL(logo), CreatedAt: o.CreatedAt, UpdatedAt: o.UpdatedAt,
	}
}

// Get profil organisasi.
func (s *Service) Get(ctx context.Context, orgID uuid.UUID) (api.Organization, error) {
	row, err := repository{s.d.Q}.org(ctx, orgID)
	if err != nil {
		return api.Organization{}, err
	}
	return toOrg(db.Organization{ID: row.ID, Name: row.Name, ShortName: row.ShortName, Slug: row.Slug, Kind: row.Kind, Address: row.Address,
		Phone: row.Phone, Email: row.Email, Website: row.Website, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt}, row.LogoFileID), nil
}

// Update mengubah profil. Nilai null/kosong pada field opsional mengosongkan field itu; field yang tidak dikirim tidak berubah.
func (s *Service) Update(ctx context.Context, orgID uuid.UUID, body []byte, req api.UpdateOrganizationRequest) (api.Organization, error) {
	var present map[string]json.RawMessage
	_ = json.Unmarshal(body, &present)
	opt := func(key string, v *string) *string {
		if _, ok := present[key]; !ok {
			return nil
		}
		if v == nil {
			e := ""
			return &e
		}
		t := strings.TrimSpace(*v)
		return &t
	}
	var email *string
	if req.Email != nil {
		e := string(*req.Email)
		email = &e
	}
	p := db.UpdateOrganizationParams{ID: orgID, Name: req.Name, ShortName: req.ShortName,
		Address: opt("address", req.Address), Phone: opt("phone", req.Phone), Email: opt("email", email), Website: opt("website", req.Website)}
	if p.Name != nil {
		t := strings.TrimSpace(*p.Name)
		if t == "" {
			return api.Organization{}, httpx.Validation("Nama wajib diisi", httpx.FieldError{Field: "name", Message: "Wajib diisi"})
		}
		p.Name = &t
	}
	var out api.Organization
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.org(ctx, orgID)
		if err != nil {
			return err
		}
		o, err := repo.updateOrg(ctx, p)
		if err != nil {
			return err
		}
		out = toOrg(o, old.LogoFileID)
		view := func(name, short, addr, phone, email, web string) map[string]any {
			return map[string]any{"name": name, "short_name": short, "address": addr, "phone": phone, "email": email, "website": web}
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "organization", EntityID: orgID, Summary: "Mengubah profil organisasi",
			Changes: audit.Diff(view(old.Name, old.ShortName, old.Address, old.Phone, old.Email, old.Website), view(o.Name, o.ShortName, o.Address, o.Phone, o.Email, o.Website))})
	})
	return out, err
}

// UploadLogo menyimpan logo (maks 512 px) dan menjadikannya logo organisasi.
func (s *Service) UploadLogo(ctx context.Context, c pauth.Claims, filename string, data io.Reader) (api.Organization, error) {
	f, err := s.files.Upload(ctx, c, files.UploadInput{Purpose: "logo", Filename: filename, Data: data, IsPublic: true})
	if err != nil {
		return api.Organization{}, err
	}
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		if _, err := (repository{q}).updateSettings(ctx, db.UpdateOrganizationSettingsParams{OrgID: c.OrgID, SetLogo: true, LogoFileID: &f.ID}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "organization_settings", EntityID: c.OrgID,
			Summary: "Mengganti logo organisasi", Changes: map[string]any{"logo_file_id": f.ID}})
	})
	if err != nil {
		return api.Organization{}, err
	}
	return s.Get(ctx, c.OrgID)
}

func toSettings(st db.OrganizationSetting) (api.OrganizationSettings, error) {
	ranges := []api.RamadanRange{}
	if len(st.RamadanRanges) > 0 {
		if err := json.Unmarshal(st.RamadanRanges, &ranges); err != nil {
			return api.OrganizationSettings{}, err
		}
	}
	mods := make([]api.ModuleKey, len(st.EnabledModules))
	for i, m := range st.EnabledModules {
		mods[i] = api.ModuleKey(m)
	}
	kop := st.KopLines
	if kop == nil {
		kop = []string{}
	}
	return api.OrganizationSettings{
		EnabledModules: mods, KopLines: kop, KopShowLogo: st.KopShowLogo, LetterNumberFormat: st.LetterNumberFormat,
		LetterNumberReset: api.LetterNumberReset(st.LetterNumberReset), LetterNumberScope: api.LetterNumberScope(st.LetterNumberScope),
		LogoFileId: st.LogoFileID, LogoUrl: logoURL(st.LogoFileID), MasjidCashPublic: st.MasjidCashPublic,
		PublicSiteEnabled: st.PublicSiteEnabled, RamadanRanges: ranges, Timezone: st.Timezone, UpdatedAt: st.UpdatedAt,
	}, nil
}

// Settings pengaturan organisasi.
func (s *Service) Settings(ctx context.Context, orgID uuid.UUID) (api.OrganizationSettings, error) {
	st, err := repository{s.d.Q}.settings(ctx, orgID)
	if err != nil {
		return api.OrganizationSettings{}, err
	}
	return toSettings(st)
}

func fieldErr(field, msg string) error {
	return httpx.Validation(msg, httpx.FieldError{Field: field, Message: msg})
}

// exampleNumberCtx konteks contoh untuk memvalidasi format nomor.
func exampleNumberCtx(short string, date time.Time) seq.NumberCtx {
	return seq.NumberCtx{Code: "KODE", OrgShort: short, Date: date}
}

// UpdateSettings memvalidasi dan menyimpan pengaturan. body mentah dipakai mendeteksi logo_file_id: null (hapus logo).
func (s *Service) UpdateSettings(ctx context.Context, orgID uuid.UUID, body []byte, req api.UpdateOrganizationSettingsRequest) (api.OrganizationSettings, error) {
	var present map[string]json.RawMessage
	_ = json.Unmarshal(body, &present)
	_, setLogo := present["logo_file_id"]

	p := db.UpdateOrganizationSettingsParams{OrgID: orgID, Timezone: req.Timezone, KopShowLogo: req.KopShowLogo,
		LetterNumberFormat: req.LetterNumberFormat, MasjidCashPublic: req.MasjidCashPublic, PublicSiteEnabled: req.PublicSiteEnabled,
		SetLogo: setLogo, LogoFileID: req.LogoFileId}
	if req.LetterNumberScope != nil {
		v := string(*req.LetterNumberScope)
		p.LetterNumberScope = &v
	}
	if req.LetterNumberReset != nil {
		v := string(*req.LetterNumberReset)
		p.LetterNumberReset = &v
	}
	if req.Timezone != nil {
		if _, err := time.LoadLocation(*req.Timezone); err != nil || *req.Timezone == "Local" {
			return api.OrganizationSettings{}, fieldErr("timezone", "Zona waktu tidak dikenal (contoh: Asia/Jakarta)")
		}
	}
	if req.KopLines != nil {
		if len(*req.KopLines) > 5 {
			return api.OrganizationSettings{}, fieldErr("kop_lines", "Maksimal 5 baris kop")
		}
		for _, l := range *req.KopLines {
			if utf8.RuneCountInString(l) > 120 {
				return api.OrganizationSettings{}, fieldErr("kop_lines", "Setiap baris kop maksimal 120 karakter")
			}
		}
		p.KopLines = slices.Clone(*req.KopLines)
		if p.KopLines == nil {
			p.KopLines = []string{}
		}
	}
	if req.RamadanRanges != nil {
		for _, r := range *req.RamadanRanges {
			if r.End.Time.Before(r.Start.Time) {
				return api.OrganizationSettings{}, fieldErr("ramadan_ranges", "Tanggal mulai harus sebelum atau sama dengan tanggal selesai")
			}
		}
		b, err := json.Marshal(*req.RamadanRanges)
		if err != nil {
			return api.OrganizationSettings{}, err
		}
		p.RamadanRanges = b
	}

	var out api.OrganizationSettings
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.settings(ctx, orgID)
		if err != nil {
			return err
		}
		if req.LetterNumberFormat != nil {
			org, err := repo.org(ctx, orgID)
			if err != nil {
				return err
			}
			if _, err := seq.FormatNumber(*req.LetterNumberFormat, 1, exampleNumberCtx(org.ShortName, time.Now())); err != nil {
				return fieldErr("letter_number_format", err.Error())
			}
		}
		if setLogo && req.LogoFileId != nil {
			f, err := repo.file(ctx, orgID, *req.LogoFileId)
			if err != nil || f.Purpose != "logo" {
				return fieldErr("logo_file_id", "Berkas logo tidak ditemukan")
			}
		}
		st, err := repo.updateSettings(ctx, p)
		if err != nil {
			return err
		}
		if out, err = toSettings(st); err != nil {
			return err
		}
		oldAPI, err := toSettings(old)
		if err != nil {
			return err
		}
		oldAPI.UpdatedAt, out.UpdatedAt = time.Time{}, time.Time{}
		changes := audit.Diff(oldAPI, out)
		out.UpdatedAt = st.UpdatedAt
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "organization_settings", EntityID: orgID,
			Summary: "Mengubah pengaturan organisasi", Changes: changes})
	})
	return out, err
}

// PreviewNumbering menghasilkan contoh nomor tanpa menyentuh counter.
func (s *Service) PreviewNumbering(ctx context.Context, orgID uuid.UUID, req api.NumberingPreviewRequest) (api.NumberingPreview, error) {
	org, err := repository{s.d.Q}.org(ctx, orgID)
	if err != nil {
		return api.NumberingPreview{}, err
	}
	st, err := repository{s.d.Q}.settings(ctx, orgID)
	if err != nil {
		return api.NumberingPreview{}, err
	}
	loc, err := time.LoadLocation(st.Timezone)
	if err != nil {
		loc = time.UTC
	}
	date := time.Now().In(loc)
	if req.Date != nil {
		date = req.Date.Time
	}
	n, code := 1, "KODE"
	if req.Sequence != nil {
		n = *req.Sequence
	}
	if req.Code != nil && *req.Code != "" {
		code = *req.Code
	}
	num, err := seq.FormatNumber(req.LetterNumberFormat, n, seq.NumberCtx{Code: code, OrgShort: org.ShortName, Date: date})
	if err != nil {
		return api.NumberingPreview{}, fieldErr("letter_number_format", err.Error())
	}
	return api.NumberingPreview{Number: num}, nil
}

// Modules katalog modul + status aktif org.
func (s *Service) Modules(ctx context.Context, orgID uuid.UUID) ([]api.ModuleInfo, error) {
	st, err := repository{s.d.Q}.settings(ctx, orgID)
	if err != nil {
		return nil, err
	}
	cat := pmodules.Catalog()
	out := make([]api.ModuleInfo, len(cat))
	for i, m := range cat {
		out[i] = api.ModuleInfo{Key: api.ModuleKey(m.Key), Name: m.Name, Enabled: slices.Contains(st.EnabledModules, m.Key)}
	}
	return out, nil
}

// SetModuleEnabled mengaktifkan/menonaktifkan modul (hanya key di katalog) dan membuang cache.
func (s *Service) SetModuleEnabled(ctx context.Context, orgID uuid.UUID, key string, enabled bool) (api.ModuleInfo, error) {
	if !pmodules.Valid(key) {
		return api.ModuleInfo{}, httpx.NotFound("Modul tidak dikenal")
	}
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		st, err := repo.settingsForUpdate(ctx, orgID)
		if err != nil {
			return err
		}
		mods := slices.DeleteFunc(slices.Clone(st.EnabledModules), func(m string) bool { return m == key })
		if enabled {
			mods = append(mods, key)
		}
		if _, err := repo.setModules(ctx, orgID, mods); err != nil {
			return err
		}
		verb := "Menonaktifkan"
		if enabled {
			verb = "Mengaktifkan"
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "organization_settings", EntityID: orgID,
			Summary: verb + " modul " + key, Changes: map[string]any{"module": key, "enabled": enabled}})
	})
	if err != nil {
		return api.ModuleInfo{}, err
	}
	s.d.Modules.Invalidate(orgID)
	for _, m := range pmodules.Catalog() {
		if m.Key == key {
			return api.ModuleInfo{Key: api.ModuleKey(key), Name: m.Name, Enabled: enabled}, nil
		}
	}
	return api.ModuleInfo{}, nil
}
