package lettersout

import (
	"context"
	"errors"
	"io"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/documents"
	"github.com/takmirin/api/internal/modules/files"
	"github.com/takmirin/api/internal/modules/lettersout/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/notify"
	"github.com/takmirin/api/internal/platform/pdf"
	"github.com/takmirin/api/internal/platform/rbac"
	"github.com/takmirin/api/internal/platform/sanitize"
	"github.com/takmirin/api/internal/platform/seq"
)

const (
	maxSigners   = 6
	maxLogoBytes = 2 << 20
)

var (
	codeRe         = regexp.MustCompile(`^[A-Z]{1,6}$`)
	letterSort     = map[string]bool{"letter_date": true, "-letter_date": true}
	templateSort   = map[string]bool{"name": true, "-name": true, "created_at": true, "-created_at": true}
	errNoDocument  = httpx.InvalidState("Surat belum memiliki dokumen tanda tangan")
	signerRoleList = func() []string {
		var out []string
		for _, r := range rbac.Roles {
			if rbac.Can(r, "documents:sign") {
				out = append(out, r)
			}
		}
		return out
	}()
)

// Service aturan bisnis templat dan surat keluar.
type Service struct {
	d     *app.Deps
	files *files.Service
	docs  documents.Service
}

// NewService membuat Service.
func NewService(d *app.Deps) *Service {
	return &Service{d: d, files: files.NewService(d), docs: documents.NewService(d)}
}

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func pgDatePtr(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	return pgDate(*t)
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func likeArg(q *string) *string {
	if q == nil || strings.TrimSpace(*q) == "" {
		return nil
	}
	e := escapeLike(strings.TrimSpace(*q))
	return &e
}

func checkSort(p *string, allowed map[string]bool, hint string) (string, error) {
	if p == nil {
		return "", nil
	}
	if !allowed[*p] {
		return "", httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan " + hint})
	}
	return *p, nil
}

func fieldErr(field, msg string) error {
	return httpx.Validation(msg, httpx.FieldError{Field: field, Message: msg})
}

func loadZone(name string) *time.Location {
	if loc, err := time.LoadLocation(name); err == nil {
		return loc
	}
	return time.FixedZone("WIB", 7*3600)
}

func derefStr(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// cleanBody menyanitasi isi HTML dari klien dan menolak placeholder tak dikenal.
func cleanBody(field, body string) (string, error) {
	clean := sanitize.HTML(body)
	if bad := unknownPlaceholders(clean); len(bad) > 0 {
		return "", fieldErr(field, "Placeholder tidak dikenal: {{"+bad[0]+"}}")
	}
	return clean, nil
}

// ---- templat ----

// ListTemplates halaman templat surat.
func (s *Service) ListTemplates(ctx context.Context, orgID uuid.UUID, p api.ListLetterTemplatesParams, page, limit int) ([]db.LetterTemplate, int64, error) {
	sort, err := checkSort(p.Sort, templateSort, "name, -name, created_at, atau -created_at")
	if err != nil {
		return nil, 0, err
	}
	q := likeArg(p.Q)
	total, err := s.d.Q.CountLetterTemplates(ctx, db.CountLetterTemplatesParams{OrgID: orgID, Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListLetterTemplates(ctx, db.ListLetterTemplatesParams{OrgID: orgID, Q: q, Sort: sort,
		RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	return rows, total, err
}

// GetTemplate satu templat.
func (s *Service) GetTemplate(ctx context.Context, orgID, id uuid.UUID) (db.LetterTemplate, error) {
	return s.d.Q.GetLetterTemplate(ctx, db.GetLetterTemplateParams{OrgID: orgID, ID: id})
}

// CreateTemplate membuat templat (HTML disanitasi, placeholder divalidasi).
func (s *Service) CreateTemplate(ctx context.Context, c pauth.Claims, req api.CreateLetterTemplateRequest) (db.LetterTemplate, error) {
	body, err := cleanBody("body_html", req.BodyHtml)
	if err != nil {
		return db.LetterTemplate{}, err
	}
	active := true
	if req.IsActive != nil {
		active = *req.IsActive
	}
	var out db.LetterTemplate
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		var err error
		out, err = q.InsertLetterTemplate(ctx, db.InsertLetterTemplateParams{OrgID: c.OrgID, Name: strings.TrimSpace(req.Name),
			Code: strings.TrimSpace(req.Code), SubjectDefault: derefStr(req.SubjectDefault), BodyHtml: body, IsActive: active})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "letter_template", EntityID: out.ID,
			Summary: "Membuat templat surat " + out.Name, Changes: map[string]any{"name": out.Name, "code": out.Code}})
	})
	return out, err
}

// UpdateTemplate mengubah templat (field absen = tidak diubah).
func (s *Service) UpdateTemplate(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateLetterTemplateRequest) (db.LetterTemplate, error) {
	p := db.UpdateLetterTemplateParams{OrgID: c.OrgID, ID: id, SubjectDefault: req.SubjectDefault, IsActive: req.IsActive}
	if req.Name != nil {
		v := strings.TrimSpace(*req.Name)
		p.Name = &v
	}
	if req.Code != nil {
		v := strings.TrimSpace(*req.Code)
		p.Code = &v
	}
	if req.BodyHtml != nil {
		body, err := cleanBody("body_html", *req.BodyHtml)
		if err != nil {
			return db.LetterTemplate{}, err
		}
		p.BodyHtml = &body
	}
	var out db.LetterTemplate
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		var err error
		out, err = q.UpdateLetterTemplate(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "letter_template", EntityID: id,
			Summary: "Mengubah templat surat " + out.Name, Changes: map[string]any{"name": out.Name, "code": out.Code}})
	})
	return out, err
}

// DeleteTemplate soft delete templat.
func (s *Service) DeleteTemplate(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		t, err := q.GetLetterTemplate(ctx, db.GetLetterTemplateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if _, err := q.SoftDeleteLetterTemplate(ctx, db.SoftDeleteLetterTemplateParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "letter_template", EntityID: id,
			Summary: "Menghapus templat surat " + t.Name})
	})
}

// ---- surat keluar: baca ----

// List halaman surat keluar.
func (s *Service) List(ctx context.Context, orgID uuid.UUID, p api.ListLettersOutParams, page, limit int) ([]db.LettersOut, int64, error) {
	sort, err := checkSort(p.Sort, letterSort, "letter_date atau -letter_date")
	if err != nil {
		return nil, 0, err
	}
	var status, code *string
	if p.Status != nil {
		v := string(*p.Status)
		status = &v
	}
	if p.Code != nil && strings.TrimSpace(*p.Code) != "" {
		v := strings.ToUpper(strings.TrimSpace(*p.Code))
		code = &v
	}
	var from, to *time.Time
	if p.From != nil {
		from = &p.From.Time
	}
	if p.To != nil {
		to = &p.To.Time
	}
	q := likeArg(p.Q)
	total, err := s.d.Q.CountLettersOut(ctx, db.CountLettersOutParams{OrgID: orgID, Status: status, Code: code,
		DateFrom: pgDatePtr(from), DateTo: pgDatePtr(to), Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListLettersOut(ctx, db.ListLettersOutParams{OrgID: orgID, Status: status, Code: code,
		DateFrom: pgDatePtr(from), DateTo: pgDatePtr(to), Q: q, Sort: sort, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	return rows, total, err
}

// Get satu surat keluar.
func (s *Service) Get(ctx context.Context, orgID, id uuid.UUID) (db.LettersOut, error) {
	return s.d.Q.GetLetterOut(ctx, db.GetLetterOutParams{OrgID: orgID, ID: id})
}

// ---- surat keluar: tulis ----

func validateSigners(ctx context.Context, q *db.Queries, orgID uuid.UUID, ids []uuid.UUID) error {
	if len(ids) > maxSigners {
		return fieldErr("signer_ids", "Jumlah penandatangan maksimal 6")
	}
	seen := map[uuid.UUID]bool{}
	for _, id := range ids {
		if seen[id] {
			return fieldErr("signer_ids", "Penandatangan tidak boleh duplikat")
		}
		seen[id] = true
	}
	if len(ids) == 0 {
		return nil
	}
	ok, err := q.ListActiveSignerUsers(ctx, db.ListActiveSignerUsersParams{OrgID: orgID, Roles: signerRoleList, Ids: ids})
	if err != nil {
		return err
	}
	if len(ok) != len(ids) {
		return fieldErr("signer_ids", "Semua penandatangan harus pengguna aktif dengan izin menandatangani")
	}
	return nil
}

func checkCode(code string) error {
	if !codeRe.MatchString(code) {
		return fieldErr("code", "Kode surat harus 1-6 huruf besar (A-Z)")
	}
	return nil
}

// Create membuat draf surat keluar. template_id (bila ada) menyalin isi templat saat body_html kosong.
func (s *Service) Create(ctx context.Context, c pauth.Claims, req api.CreateLetterOutRequest) (db.LettersOut, error) {
	if err := checkCode(req.Code); err != nil {
		return db.LettersOut{}, err
	}
	body := req.BodyHtml
	var signers []uuid.UUID
	if req.SignerIds != nil {
		signers = *req.SignerIds
	}
	var out db.LettersOut
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		if err := validateSigners(ctx, q, c.OrgID, signers); err != nil {
			return err
		}
		if req.TemplateId != nil {
			t, err := q.GetLetterTemplate(ctx, db.GetLetterTemplateParams{OrgID: c.OrgID, ID: *req.TemplateId})
			if errors.Is(err, pgx.ErrNoRows) {
				return fieldErr("template_id", "Templat tidak ditemukan")
			}
			if err != nil {
				return err
			}
			if strings.TrimSpace(body) == "" {
				body = t.BodyHtml
			}
		}
		clean, err := cleanBody("body_html", body)
		if err != nil {
			return err
		}
		if signers == nil {
			signers = []uuid.UUID{}
		}
		out, err = q.InsertLetterOut(ctx, db.InsertLetterOutParams{OrgID: c.OrgID, TemplateID: req.TemplateId, Code: req.Code,
			Recipient: strings.TrimSpace(req.Recipient), Subject: strings.TrimSpace(req.Subject), BodyHtml: clean,
			LetterDate: pgDate(req.LetterDate.Time), SignerIds: signers, CreatedBy: &c.UserID})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "letter_out", EntityID: out.ID,
			Summary: "Membuat draf surat keluar " + out.Subject, Changes: map[string]any{"subject": out.Subject, "recipient": out.Recipient, "code": out.Code}})
	})
	return out, err
}

// Update mengubah draf (hanya status draft; selain itu 409).
func (s *Service) Update(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateLetterOutRequest) (db.LettersOut, error) {
	p := db.UpdateLetterOutDraftParams{OrgID: c.OrgID, ID: id, SetTemplate: req.TemplateId != nil, TemplateID: req.TemplateId}
	var fields []string
	if req.Code != nil {
		if err := checkCode(*req.Code); err != nil {
			return db.LettersOut{}, err
		}
		p.Code = req.Code
		fields = append(fields, "code")
	}
	if req.Recipient != nil {
		v := strings.TrimSpace(*req.Recipient)
		p.Recipient = &v
		fields = append(fields, "recipient")
	}
	if req.Subject != nil {
		v := strings.TrimSpace(*req.Subject)
		p.Subject = &v
		fields = append(fields, "subject")
	}
	if req.BodyHtml != nil {
		clean, err := cleanBody("body_html", *req.BodyHtml)
		if err != nil {
			return db.LettersOut{}, err
		}
		p.BodyHtml = &clean
		fields = append(fields, "body_html")
	}
	if req.LetterDate != nil {
		p.LetterDate = pgDate(req.LetterDate.Time)
		fields = append(fields, "letter_date")
	}
	if req.SignerIds != nil {
		p.SignerIds = *req.SignerIds
		if p.SignerIds == nil {
			p.SignerIds = []uuid.UUID{}
		}
		fields = append(fields, "signer_ids")
	}
	var out db.LettersOut
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterOut(ctx, db.LockLetterOutParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if l.Status != "draft" {
			return httpx.InvalidState("Surat hanya dapat diubah saat berstatus draft")
		}
		if req.SignerIds != nil {
			if err := validateSigners(ctx, q, c.OrgID, p.SignerIds); err != nil {
				return err
			}
		}
		if req.TemplateId != nil {
			if _, err := q.GetLetterTemplate(ctx, db.GetLetterTemplateParams{OrgID: c.OrgID, ID: *req.TemplateId}); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return fieldErr("template_id", "Templat tidak ditemukan")
				}
				return err
			}
			fields = append(fields, "template_id")
		}
		out, err = q.UpdateLetterOutDraft(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "letter_out", EntityID: id,
			Summary: "Mengubah draf surat keluar " + out.Subject, Changes: map[string]any{"fields": fields}})
	})
	return out, err
}

// Delete soft delete draf (belum bernomor).
func (s *Service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterOut(ctx, db.LockLetterOutParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if l.Status != "draft" {
			return httpx.InvalidState("Surat hanya dapat dihapus saat berstatus draft")
		}
		if _, err := q.SoftDeleteLetterOutDraft(ctx, db.SoftDeleteLetterOutDraftParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "letter_out", EntityID: id,
			Summary: "Menghapus draf surat keluar " + l.Subject})
	})
}

// Submit draft -> review setelah validasi kelengkapan.
func (s *Service) Submit(ctx context.Context, c pauth.Claims, id uuid.UUID) (db.LettersOut, error) {
	var out db.LettersOut
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterOut(ctx, db.LockLetterOutParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if l.Status != "draft" {
			return httpx.InvalidState("Hanya surat berstatus draft yang dapat diajukan")
		}
		var errs []httpx.FieldError
		if strings.TrimSpace(l.Recipient) == "" {
			errs = append(errs, httpx.FieldError{Field: "recipient", Message: "Penerima wajib diisi"})
		}
		if strings.TrimSpace(l.Subject) == "" {
			errs = append(errs, httpx.FieldError{Field: "subject", Message: "Perihal wajib diisi"})
		}
		if strings.TrimSpace(sanitize.Plain(l.BodyHtml)) == "" {
			errs = append(errs, httpx.FieldError{Field: "body_html", Message: "Isi surat wajib diisi"})
		}
		if len(l.SignerIds) < 1 {
			errs = append(errs, httpx.FieldError{Field: "signer_ids", Message: "Minimal satu penandatangan"})
		}
		if len(errs) > 0 {
			return httpx.Validation("Surat belum lengkap", errs...)
		}
		out, err = q.SubmitLetterOut(ctx, db.SubmitLetterOutParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "letter_out", EntityID: id,
			Summary: "Mengajukan surat keluar untuk ditelaah " + out.Subject, Changes: map[string]any{"status": "review"}})
	})
	return out, err
}

// Reject review -> draft dengan catatan; pembuat dinotifikasi.
func (s *Service) Reject(ctx context.Context, c pauth.Claims, id uuid.UUID, note string) (db.LettersOut, error) {
	note = strings.TrimSpace(note)
	if note == "" {
		return db.LettersOut{}, fieldErr("note", "Catatan wajib diisi")
	}
	var out db.LettersOut
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterOut(ctx, db.LockLetterOutParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if l.Status != "review" {
			return httpx.InvalidState("Hanya surat berstatus review yang dapat ditolak")
		}
		out, err = q.RejectLetterOut(ctx, db.RejectLetterOutParams{OrgID: c.OrgID, ID: id, Note: &note})
		if err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Reject, EntityType: "letter_out", EntityID: id,
			Summary: "Menolak surat keluar " + out.Subject, Changes: map[string]any{"note": note}}); err != nil {
			return err
		}
		return notifyCreator(ctx, tx, out, "letter_out_rejected", "Surat keluar dikembalikan ke draf", note)
	})
	return out, err
}

func notifyCreator(ctx context.Context, tx pgx.Tx, l db.LettersOut, typ, title, body string) error {
	if l.CreatedBy == nil {
		return nil
	}
	return notify.Create(ctx, tx, notify.Notification{OrgID: l.OrgID, UserID: *l.CreatedBy, Type: typ, Title: title, Body: body,
		Link: "/surat/keluar/" + l.ID.String()})
}

// Void signing -> void; dokumen dibatalkan, nomor tetap dipegang surat.
func (s *Service) Void(ctx context.Context, c pauth.Claims, id uuid.UUID, reason string) (db.LettersOut, error) {
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return db.LettersOut{}, fieldErr("reason", "Alasan wajib diisi")
	}
	var out db.LettersOut
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterOut(ctx, db.LockLetterOutParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if l.Status != "signing" {
			return httpx.InvalidState("Hanya surat dalam proses tanda tangan yang dapat dibatalkan")
		}
		if l.DocumentID == nil {
			return errNoDocument
		}
		if err := s.docs.Cancel(ctx, tx, *l.DocumentID, reason); err != nil {
			return err
		}
		out, err = q.VoidLetterOut(ctx, db.VoidLetterOutParams{OrgID: c.OrgID, ID: id, Reason: &reason})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Void, EntityType: "letter_out", EntityID: id,
			Summary: "Membatalkan surat keluar " + derefStr(out.NumberText), Changes: map[string]any{"reason": reason, "number_text": derefStr(out.NumberText)}})
	})
	return out, err
}

// ---- penomoran + PDF ----

// orgRender data organisasi yang dibutuhkan untuk merender surat.
type orgRender struct {
	org      db.GetOrganizationRow
	settings db.OrganizationSetting
	loc      *time.Location
}

func loadOrgRender(ctx context.Context, q *db.Queries, orgID uuid.UUID) (orgRender, error) {
	org, err := q.GetOrganization(ctx, orgID)
	if err != nil {
		return orgRender{}, err
	}
	st, err := q.GetOrganizationSettings(ctx, orgID)
	if err != nil {
		return orgRender{}, err
	}
	return orgRender{org: org, settings: st, loc: loadZone(st.Timezone)}, nil
}

// letterTime tanggal surat sebagai waktu pada zona org (dasar period_key dan {BULAN}/{TAHUN}).
func (o orgRender) letterTime(l db.LettersOut) time.Time {
	d := l.LetterDate.Time
	return time.Date(d.Year(), d.Month(), d.Day(), 12, 0, 0, 0, o.loc)
}

// logo membaca logo kop bila diaktifkan; kegagalan membaca logo tidak menggagalkan render.
func (s *Service) logo(ctx context.Context, q *db.Queries, o orgRender) []byte {
	if !o.settings.KopShowLogo || o.settings.LogoFileID == nil {
		return nil
	}
	f, err := q.GetFile(ctx, db.GetFileParams{OrgID: o.org.ID, ID: *o.settings.LogoFileID})
	if err != nil {
		return nil
	}
	rc, err := s.d.Storage.Open(ctx, f.StorageKey)
	if err != nil {
		return nil
	}
	defer rc.Close()
	b, err := io.ReadAll(io.LimitReader(rc, maxLogoBytes))
	if err != nil {
		return nil
	}
	return b
}

// renderHTML menyusun HTML surat lengkap (kop + isi dengan placeholder terisi).
func (s *Service) renderHTML(ctx context.Context, q *db.Queries, o orgRender, l db.LettersOut, number string) string {
	body := sanitize.HTML(l.BodyHtml)
	v := letterValues{Nomor: number, Tanggal: formatDateID(o.letterTime(l)), Perihal: l.Subject, Penerima: l.Recipient,
		Org: o.org.Name, AlamatOrg: o.org.Address}
	filled := fillPlaceholders(body, v)
	if !hasNomorPlaceholder(body) {
		filled = headerBlock(v) + filled
	}
	return pdf.LetterLayout(pdf.OrgInfo{Name: o.org.Name, Address: o.org.Address}, o.settings.KopLines, s.logo(ctx, q, o), filled)
}

// Approve (INTI): review -> signing dalam satu transaksi: kunci baris, alokasikan nomor, render PDF bernomor,
// simpan berkas, buat dokumen tanda tangan. Kegagalan di langkah mana pun = rollback penuh (counter tidak naik).
func (s *Service) Approve(ctx context.Context, c pauth.Claims, id uuid.UUID) (db.LettersOut, error) {
	var out db.LettersOut
	var savedKey string
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterOut(ctx, db.LockLetterOutParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if l.Status != "review" {
			return httpx.InvalidState("Hanya surat berstatus review yang dapat disetujui")
		}
		o, err := loadOrgRender(ctx, q, c.OrgID)
		if err != nil {
			return err
		}
		when := o.letterTime(l)
		scopeKey := seq.ScopeKey(o.settings.LetterNumberScope, "letters_out", l.Code)
		periodKey := seq.PeriodKey(o.settings.LetterNumberReset, when)
		n, err := seq.Next(ctx, tx, c.OrgID, scopeKey, periodKey)
		if err != nil {
			return err
		}
		number, err := seq.FormatNumber(o.settings.LetterNumberFormat, n, seq.NumberCtx{Code: l.Code, OrgShort: o.org.ShortName, Date: when})
		if err != nil {
			return httpx.Validation("Format penomoran tidak valid: " + err.Error())
		}
		html := s.renderHTML(ctx, q, o, l, number)
		data, err := s.d.PDF.HTMLToPDF(ctx, html, pdf.Options{PageSize: "A4"})
		if err != nil && ctx.Err() == nil {
			// Chromium sesekali gagal start saat beban tinggi; satu kali coba ulang (masih di dalam transaksi, tanpa nomor bolong).
			s.d.Log.Warn().Err(err).Str("letter_id", id.String()).Msg("lettersout: render PDF gagal, mencoba ulang sekali")
			data, err = s.d.PDF.HTMLToPDF(ctx, html, pdf.Options{PageSize: "A4"})
		}
		if err != nil {
			return err
		}
		f, err := s.files.Save(ctx, tx, q, files.SaveInput{OrgID: c.OrgID, CreatedBy: &c.UserID, Purpose: "letter_pdf",
			Name: "surat-" + strings.NewReplacer("/", "-", " ", "-").Replace(number) + ".pdf", Mime: "application/pdf", Data: data})
		if err != nil {
			return err
		}
		savedKey = f.StorageKey
		creator := c.UserID
		if l.CreatedBy != nil {
			creator = *l.CreatedBy
		}
		doc, err := s.docs.CreateForLetterOut(ctx, tx, documents.CreateForLetterOutInput{OrgID: c.OrgID, CreatedBy: creator,
			LetterOutID: l.ID, Title: l.Subject, FileID: f.ID, SignerIDs: l.SignerIds})
		if err != nil {
			return err
		}
		seq32 := int32(n)
		out, err = q.ApproveLetterOut(ctx, db.ApproveLetterOutParams{OrgID: c.OrgID, ID: id, NumberSeq: &seq32, NumberText: &number,
			ScopeKey: &scopeKey, PeriodKey: &periodKey, DocumentID: &doc.ID})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Approve, EntityType: "letter_out", EntityID: id,
			Summary: "Menyetujui surat keluar " + number, Changes: map[string]any{"number_text": number, "document_id": doc.ID.String()}})
	})
	if err != nil {
		if savedKey != "" {
			_ = s.d.Storage.Delete(context.WithoutCancel(ctx), savedKey) // blob yatim akibat rollback
		}
		return db.LettersOut{}, err
	}
	return out, nil
}

// Preview PDF draf bertanda air; tidak menaikkan counter.
func (s *Service) Preview(ctx context.Context, orgID, id uuid.UUID) ([]byte, error) {
	l, err := s.d.Q.GetLetterOut(ctx, db.GetLetterOutParams{OrgID: orgID, ID: id})
	if err != nil {
		return nil, err
	}
	o, err := loadOrgRender(ctx, s.d.Q, orgID)
	if err != nil {
		return nil, err
	}
	number := unnumbered
	if l.NumberText != nil {
		number = *l.NumberText
	}
	html := pdf.Watermark(s.renderHTML(ctx, s.d.Q, o, l, number), "DRAFT")
	return s.d.PDF.HTMLToPDF(ctx, html, pdf.Options{PageSize: "A4"})
}

// OpenPDF membuka PDF resmi: published -> berkas bertanda tangan; signing/void -> PDF bernomor tanpa TTD.
func (s *Service) OpenPDF(ctx context.Context, orgID, id uuid.UUID) (db.File, io.ReadCloser, error) {
	l, err := s.d.Q.GetLetterOut(ctx, db.GetLetterOutParams{OrgID: orgID, ID: id})
	if err != nil {
		return db.File{}, nil, err
	}
	if l.DocumentID == nil || l.Status == "draft" || l.Status == "review" {
		return db.File{}, nil, httpx.InvalidState("Surat belum bernomor; gunakan pratinjau")
	}
	doc, err := s.d.Q.GetDocument(ctx, db.GetDocumentParams{OrgID: orgID, ID: *l.DocumentID})
	if err != nil {
		return db.File{}, nil, err
	}
	fid := doc.FileID
	if l.Status == "published" {
		if doc.SignedFileID == nil {
			return db.File{}, nil, httpx.NotFound("Berkas bertanda tangan tidak ditemukan")
		}
		fid = *doc.SignedFileID
	}
	f, err := s.d.Q.GetFile(ctx, db.GetFileParams{OrgID: orgID, ID: fid})
	if err != nil {
		return db.File{}, nil, err
	}
	rc, err := s.d.Storage.Open(ctx, f.StorageKey)
	if err != nil {
		return db.File{}, nil, httpx.NotFound("Isi berkas tidak ditemukan")
	}
	return f, rc, nil
}

// ---- hook dokumen ----

// onDocumentCompleted: penandatangan terakhir selesai -> surat published (dalam tx sign).
func onDocumentCompleted(ctx context.Context, tx pgx.Tx, doc documents.Document) error {
	return finishLetter(ctx, tx, doc, func(q *db.Queries, l db.LettersOut) (db.LettersOut, error) {
		return q.PublishLetterOut(ctx, db.PublishLetterOutParams{OrgID: l.OrgID, ID: l.ID})
	}, audit.Publish, "Surat keluar terbit ", "letter_out_published", "Surat keluar terbit", "Seluruh penandatangan telah selesai")
}

// onDocumentDeclined: penandatangan menolak -> surat void, nomor tetap.
func onDocumentDeclined(ctx context.Context, tx pgx.Tx, doc documents.Document) error {
	reason := derefStr(doc.DeclinedReason)
	return finishLetter(ctx, tx, doc, func(q *db.Queries, l db.LettersOut) (db.LettersOut, error) {
		return q.VoidLetterOutByDecline(ctx, db.VoidLetterOutByDeclineParams{OrgID: l.OrgID, ID: l.ID, Reason: &reason})
	}, audit.Void, "Surat keluar batal (TTD ditolak) ", "letter_out_voided", "Penandatanganan surat ditolak", reason)
}

func finishLetter(ctx context.Context, tx pgx.Tx, doc documents.Document, update func(*db.Queries, db.LettersOut) (db.LettersOut, error),
	action, summary, notifType, title, body string) error {
	if doc.Kind != "letter_out" {
		return nil
	}
	q := db.New(tx)
	l, err := q.LockLetterOutByDocument(ctx, db.LockLetterOutByDocumentParams{OrgID: doc.OrgID, DocumentID: &doc.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if l.Status != "signing" {
		return nil
	}
	out, err := update(q, l)
	if err != nil {
		return err
	}
	if err := audit.Record(ctx, tx, audit.Entry{Action: action, EntityType: "letter_out", EntityID: out.ID, OrgID: doc.OrgID,
		Summary: summary + derefStr(out.NumberText)}); err != nil {
		return err
	}
	return notifyCreator(ctx, tx, out, notifType, title, body)
}
