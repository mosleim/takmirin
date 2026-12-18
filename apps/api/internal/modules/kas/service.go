package kas

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/kas/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

const (
	defaultTZ    = "Asia/Jakarta"
	sourceManual = "manual"
	sourceDonate = "donation"
	typeIn       = "in"
	typeOut      = "out"
)

var (
	inCategories  = map[string]bool{"infaq_jumat": true, "donasi": true, "zakat": true, "wakaf": true, "saldo_awal": true, "lainnya": true}
	outCategories = map[string]bool{"operasional": true, "listrik_air": true, "kebersihan": true, "honor": true, "kegiatan": true, "pembangunan": true, "sosial": true, "lainnya": true}
	sortAllowlist = map[string]bool{"": true, "occurred_on": true, "-occurred_on": true, "amount": true, "-amount": true}
)

// Service aturan bisnis kas.
type Service struct{ d *app.Deps }

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d} }

func lockKey(orgID uuid.UUID) string { return "kas:" + orgID.String() }

// lock menserialkan semua penulisan kas per org sampai transaksi selesai (urutan sisip = urutan kronologis).
func lock(ctx context.Context, q *db.Queries, orgID uuid.UUID) error {
	return q.LockCash(ctx, lockKey(orgID))
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func ptrNonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func pgDatePtr(d *openapi_types.Date) pgtype.Date {
	if d == nil {
		return pgtype.Date{}
	}
	return pgDate(d.Time)
}

func orgLoc(ctx context.Context, q *db.Queries, orgID uuid.UUID) *time.Location {
	tz, err := q.GetOrgTimezone(ctx, orgID)
	if err != nil {
		tz = defaultTZ
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		loc, _ = time.LoadLocation(defaultTZ)
	}
	return loc
}

// today tanggal kalender hari ini di zona org (sebagai UTC 00:00).
func today(loc *time.Location) time.Time {
	n := time.Now().In(loc)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, time.UTC)
}

func fieldErr(field, msg string) error {
	return httpx.Validation(msg, httpx.FieldError{Field: field, Message: msg})
}

func validateCategory(typ, category string) error {
	switch typ {
	case typeIn:
		if !inCategories[category] {
			return fieldErr("category", "Kategori tidak sesuai untuk transaksi masuk")
		}
	case typeOut:
		if !outCategories[category] {
			return fieldErr("category", "Kategori tidak sesuai untuk transaksi keluar")
		}
	default:
		return fieldErr("type", "Jenis transaksi tidak valid")
	}
	return nil
}

func validateDate(d time.Time, loc *time.Location) error {
	if d.After(today(loc).AddDate(0, 0, 1)) {
		return fieldErr("occurred_on", "Tanggal tidak boleh lebih dari 1 hari ke depan")
	}
	return nil
}

func toCash(r db.ListCashTransactionsRow) api.CashTransaction {
	var att *string
	if r.AttachmentFileID != nil {
		u := "/api/v1/files/" + r.AttachmentFileID.String()
		att = &u
	}
	return api.CashTransaction{Amount: r.Amount, AttachmentFileId: r.AttachmentFileID, AttachmentUrl: att, BalanceAfter: r.BalanceAfter,
		Category: api.CashCategory(r.Category), CreatedAt: r.CreatedAt, CreatedBy: r.CreatedBy, Description: ptrNonEmpty(r.Description),
		DonationId: r.DonationID, Id: r.ID, OccurredOn: openapi_types.Date{Time: r.OccurredOn.Time}, Source: api.CashSource(r.Source),
		Type: api.CashType(r.Type), UpdatedAt: r.UpdatedAt}
}

func auditView(t api.CashTransaction) map[string]any {
	return map[string]any{"occurred_on": t.OccurredOn.Format("2006-01-02"), "type": t.Type, "category": t.Category, "amount": t.Amount,
		"description": t.Description, "attachment_file_id": t.AttachmentFileId, "source": t.Source}
}

func (s *Service) view(ctx context.Context, q *db.Queries, orgID, id uuid.UUID) (api.CashTransaction, error) {
	rows, err := q.ListCashTransactions(ctx, db.ListCashTransactionsParams{OrgID: orgID, ID: &id, RowLimit: 1})
	if err != nil {
		return api.CashTransaction{}, err
	}
	if len(rows) == 0 {
		return api.CashTransaction{}, pgx.ErrNoRows
	}
	return toCash(rows[0]), nil
}

func (s *Service) checkAttachment(ctx context.Context, q *db.Queries, orgID uuid.UUID, id *uuid.UUID) error {
	if id == nil {
		return nil
	}
	f, err := q.GetFile(ctx, db.GetFileParams{OrgID: orgID, ID: *id})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && f.Purpose != "cash_attachment") {
		return fieldErr("attachment_file_id", "Lampiran tidak valid (harus berkas dengan purpose cash_attachment)")
	}
	return err
}

// Create mencatat transaksi manual.
func (s *Service) Create(ctx context.Context, c pauth.Claims, req api.CreateCashTransactionRequest) (api.CashTransaction, error) {
	if req.Amount <= 0 {
		return api.CashTransaction{}, fieldErr("amount", "Jumlah harus lebih dari 0")
	}
	if err := validateCategory(string(req.Type), string(req.Category)); err != nil {
		return api.CashTransaction{}, err
	}
	if err := validateDate(req.OccurredOn.Time, orgLoc(ctx, s.d.Q, c.OrgID)); err != nil {
		return api.CashTransaction{}, err
	}
	var out api.CashTransaction
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		if err := lock(ctx, q, c.OrgID); err != nil {
			return err
		}
		if err := s.checkAttachment(ctx, q, c.OrgID, req.AttachmentFileId); err != nil {
			return err
		}
		row, err := q.CreateCashTransaction(ctx, db.CreateCashTransactionParams{OrgID: c.OrgID, OccurredOn: pgDate(req.OccurredOn.Time),
			Type: string(req.Type), Category: string(req.Category), Amount: req.Amount, Description: strings.TrimSpace(deref(req.Description)),
			Source: sourceManual, AttachmentFileID: req.AttachmentFileId, CreatedBy: &c.UserID})
		if err != nil {
			return err
		}
		if out, err = s.view(ctx, q, c.OrgID, row.ID); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "cash_transaction", EntityID: row.ID,
			Summary: fmt.Sprintf("Mencatat %s kas %s %s", cashTypeLabel(out.Type), categoryLabels[string(out.Category)], rupiah(out.Amount)), Changes: auditView(out)})
	})
	return out, err
}

func cashTypeLabel(t api.CashType) string {
	if t == api.Out {
		return "pengeluaran"
	}
	return "pemasukan"
}

// Get satu transaksi dengan saldo berjalannya.
func (s *Service) Get(ctx context.Context, orgID, id uuid.UUID) (api.CashTransaction, error) {
	return s.view(ctx, s.d.Q, orgID, id)
}

func donationLocked(cur db.MasjidCashTransaction) error {
	if cur.Source != sourceDonate {
		return nil
	}
	ref := ""
	if cur.DonationID != nil {
		ref = " " + cur.DonationID.String()
	}
	return httpx.InvalidState("Transaksi ini berasal dari donasi" + ref + "; ubah atau hapus melalui donasi tersebut")
}

// Update mengubah transaksi manual (field nil = tidak diubah).
func (s *Service) Update(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateCashTransactionRequest) (api.CashTransaction, error) {
	var out api.CashTransaction
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		if err := lock(ctx, q, c.OrgID); err != nil {
			return err
		}
		cur, err := q.GetCashTransactionForUpdate(ctx, db.GetCashTransactionForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if err := donationLocked(cur); err != nil {
			return err
		}
		before, err := s.view(ctx, q, c.OrgID, id)
		if err != nil {
			return err
		}
		typ, cat := cur.Type, cur.Category
		p := db.UpdateCashTransactionParams{OrgID: c.OrgID, ID: id, Amount: req.Amount, AttachmentFileID: req.AttachmentFileId}
		if req.Type != nil {
			typ = string(*req.Type)
			p.Type = &typ
		}
		if req.Category != nil {
			cat = string(*req.Category)
			p.Category = &cat
		}
		if err := validateCategory(typ, cat); err != nil {
			return err
		}
		if req.Amount != nil && *req.Amount <= 0 {
			return fieldErr("amount", "Jumlah harus lebih dari 0")
		}
		if req.OccurredOn != nil {
			if err := validateDate(req.OccurredOn.Time, orgLoc(ctx, q, c.OrgID)); err != nil {
				return err
			}
			p.OccurredOn = pgDate(req.OccurredOn.Time)
		}
		if req.Description != nil {
			d := strings.TrimSpace(*req.Description)
			p.Description = &d
		}
		if err := s.checkAttachment(ctx, q, c.OrgID, req.AttachmentFileId); err != nil {
			return err
		}
		if _, err := q.UpdateCashTransaction(ctx, p); err != nil {
			return err
		}
		if out, err = s.view(ctx, q, c.OrgID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "cash_transaction", EntityID: id,
			Summary: "Mengubah transaksi kas", Changes: audit.Diff(auditView(before), auditView(out))})
	})
	return out, err
}

// Delete soft delete transaksi manual.
func (s *Service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		if err := lock(ctx, q, c.OrgID); err != nil {
			return err
		}
		cur, err := q.GetCashTransactionForUpdate(ctx, db.GetCashTransactionForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if err := donationLocked(cur); err != nil {
			return err
		}
		before, err := s.view(ctx, q, c.OrgID, id)
		if err != nil {
			return err
		}
		if _, err := q.SoftDeleteCashTransaction(ctx, db.SoftDeleteCashTransactionParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "cash_transaction", EntityID: id,
			Summary: "Menghapus transaksi kas", Changes: auditView(before)})
	})
}

// List transaksi: saldo berjalan dihitung atas seluruh transaksi lalu difilter/dipaginasi.
func (s *Service) List(ctx context.Context, orgID uuid.UUID, p api.ListCashTransactionsParams, page, limit int) ([]api.CashTransaction, int64, error) {
	sortKey := deref(p.Sort)
	if !sortAllowlist[sortKey] {
		return nil, 0, httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan occurred_on atau amount"})
	}
	if p.From != nil && p.To != nil && p.To.Before(p.From.Time) {
		return nil, 0, fieldErr("to", "to tidak boleh sebelum from")
	}
	var typ, cat, q *string
	if p.Type != nil {
		v := string(*p.Type)
		typ = &v
	}
	if p.Category != nil {
		v := string(*p.Category)
		cat = &v
	}
	if p.Q != nil && strings.TrimSpace(*p.Q) != "" {
		e := escapeLike(strings.TrimSpace(*p.Q))
		q = &e
	}
	total, err := s.d.Q.CountCashTransactions(ctx, db.CountCashTransactionsParams{OrgID: orgID, FromDate: pgDatePtr(p.From), ToDate: pgDatePtr(p.To), Type: typ, Category: cat, Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListCashTransactions(ctx, db.ListCashTransactionsParams{OrgID: orgID, FromDate: pgDatePtr(p.From), ToDate: pgDatePtr(p.To),
		Type: typ, Category: cat, Q: q, Sort: sortKey, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, 0, err
	}
	out := make([]api.CashTransaction, len(rows))
	for i, r := range rows {
		out[i] = toCash(r)
	}
	return out, total, nil
}

// Summary saldo kini serta total masuk/keluar bulan berjalan (zona org).
func (s *Service) Summary(ctx context.Context, orgID uuid.UUID) (api.CashSummary, error) {
	loc := orgLoc(ctx, s.d.Q, orgID)
	t := today(loc)
	start := time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC)
	row, err := s.d.Q.CashSummary(ctx, db.CashSummaryParams{OrgID: orgID, MonthStart: pgDate(start), MonthEnd: pgDate(start.AddDate(0, 1, -1))})
	if err != nil {
		return api.CashSummary{}, err
	}
	return api.CashSummary{Balance: row.Balance, Month: start.Format("2006-01"), MonthIn: row.MonthIn, MonthOut: row.MonthOut}, nil
}

// ---- API untuk modul donors (transaksi DB yang sama) ----

// DonationCash data transaksi kas yang berasal dari sebuah donasi.
type DonationCash struct {
	OrgID       uuid.UUID
	DonationID  uuid.UUID
	ActorID     uuid.UUID
	OccurredOn  time.Time
	Amount      int64
	Category    string // kategori masuk
	Description string
}

func (in DonationCash) validate() error {
	if in.Amount <= 0 {
		return fieldErr("amount", "Jumlah harus lebih dari 0")
	}
	return validateCategory(typeIn, in.Category)
}

// CreateFromDonation membuat transaksi kas masuk (source=donation) di tx pemanggil dan mengembalikan id-nya.
func (s *Service) CreateFromDonation(ctx context.Context, tx pgx.Tx, in DonationCash) (uuid.UUID, error) {
	if err := in.validate(); err != nil {
		return uuid.Nil, err
	}
	q := s.d.Q.WithTx(tx)
	if err := lock(ctx, q, in.OrgID); err != nil {
		return uuid.Nil, err
	}
	var by *uuid.UUID
	if in.ActorID != uuid.Nil {
		by = &in.ActorID
	}
	row, err := q.CreateCashTransaction(ctx, db.CreateCashTransactionParams{OrgID: in.OrgID, OccurredOn: pgDate(in.OccurredOn), Type: typeIn,
		Category: in.Category, Amount: in.Amount, Description: in.Description, Source: sourceDonate, DonationID: &in.DonationID, CreatedBy: by})
	if err != nil {
		return uuid.Nil, err
	}
	err = audit.Record(ctx, tx, audit.Entry{Action: audit.Create, OrgID: in.OrgID, EntityType: "cash_transaction", EntityID: row.ID,
		Summary: fmt.Sprintf("Kas masuk dari donasi %s", rupiah(in.Amount)), Changes: map[string]any{"donation_id": in.DonationID, "amount": in.Amount,
			"category": in.Category, "occurred_on": in.OccurredOn.Format("2006-01-02")}})
	return row.ID, err
}

// UpdateFromDonation menyinkronkan jumlah/tanggal/kategori/keterangan transaksi kas milik donasi.
func (s *Service) UpdateFromDonation(ctx context.Context, tx pgx.Tx, in DonationCash) error {
	if err := in.validate(); err != nil {
		return err
	}
	q := s.d.Q.WithTx(tx)
	if err := lock(ctx, q, in.OrgID); err != nil {
		return err
	}
	cur, err := q.GetCashTransactionByDonationForUpdate(ctx, db.GetCashTransactionByDonationForUpdateParams{OrgID: in.OrgID, DonationID: &in.DonationID})
	if err != nil {
		return err
	}
	desc := in.Description
	if _, err := q.UpdateCashTransaction(ctx, db.UpdateCashTransactionParams{OrgID: in.OrgID, ID: cur.ID, OccurredOn: pgDate(in.OccurredOn),
		Category: &in.Category, Amount: &in.Amount, Description: &desc}); err != nil {
		return err
	}
	return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, OrgID: in.OrgID, EntityType: "cash_transaction", EntityID: cur.ID,
		Summary: "Menyinkronkan kas dari perubahan donasi", Changes: map[string]any{
			"amount":      map[string]any{"from": cur.Amount, "to": in.Amount},
			"category":    map[string]any{"from": cur.Category, "to": in.Category},
			"occurred_on": map[string]any{"from": cur.OccurredOn.Time.Format("2006-01-02"), "to": in.OccurredOn.Format("2006-01-02")}}})
}

// DeleteFromDonation soft delete transaksi kas milik donasi; no-op bila tidak ada.
func (s *Service) DeleteFromDonation(ctx context.Context, tx pgx.Tx, orgID, donationID uuid.UUID) error {
	q := s.d.Q.WithTx(tx)
	if err := lock(ctx, q, orgID); err != nil {
		return err
	}
	cur, err := q.GetCashTransactionByDonationForUpdate(ctx, db.GetCashTransactionByDonationForUpdateParams{OrgID: orgID, DonationID: &donationID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if _, err := q.SoftDeleteCashTransaction(ctx, db.SoftDeleteCashTransactionParams{OrgID: orgID, ID: cur.ID}); err != nil {
		return err
	}
	return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, OrgID: orgID, EntityType: "cash_transaction", EntityID: cur.ID,
		Summary: "Menghapus kas karena donasi dihapus", Changes: map[string]any{"donation_id": donationID, "amount": cur.Amount}})
}
