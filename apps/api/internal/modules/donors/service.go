package donors

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/donors/api"
	"github.com/takmirin/api/internal/modules/kas"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/seq"
)

const (
	defaultTZ      = "Asia/Jakarta"
	receiptScope   = "receipt"
	receiptFormat  = "KW/{NOMOR:4}/{BULAN_ROMAWI}/{TAHUN}"
	statusPending  = "pending"
	statusReceived = "received"
	statusCancel   = "cancelled"
)

// purposeCategory pemetaan tujuan donasi -> kategori kas masuk.
var purposeCategory = map[string]string{"infaq": "donasi", "sedekah": "donasi", "zakat": "zakat", "wakaf": "wakaf", "pembangunan": "donasi", "lainnya": "lainnya"}

var purposeLabels = map[string]string{"infaq": "Infaq", "sedekah": "Sedekah", "zakat": "Zakat", "wakaf": "Wakaf", "pembangunan": "Pembangunan", "lainnya": "Lainnya"}

var (
	donorSort    = map[string]bool{"": true, "name": true, "-name": true, "created_at": true, "-created_at": true}
	donationSort = map[string]bool{"": true, "amount": true, "-amount": true, "received_on": true}
)

// Service aturan bisnis donatur, donasi, dan donasi rutin.
type Service struct {
	d   *app.Deps
	kas *kas.Service
}

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d, kas: kas.NewService(d)} }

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

func trimPtr(s *string) *string {
	if s == nil {
		return nil
	}
	t := strings.TrimSpace(*s)
	return &t
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func qParam(q *string) *string {
	if q == nil || strings.TrimSpace(*q) == "" {
		return nil
	}
	e := escapeLike(strings.TrimSpace(*q))
	return &e
}

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func pgDatePtr(d *openapi_types.Date) pgtype.Date {
	if d == nil {
		return pgtype.Date{}
	}
	return pgDate(d.Time)
}

func apiDatePtr(d pgtype.Date) *openapi_types.Date {
	if !d.Valid {
		return nil
	}
	return &openapi_types.Date{Time: d.Time}
}

func fieldErr(field, msg string) error {
	return httpx.Validation(msg, httpx.FieldError{Field: field, Message: msg})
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

func dayOf(t time.Time, loc *time.Location) time.Time {
	n := t.In(loc)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, time.UTC)
}

func checkNotFuture(d time.Time, loc *time.Location, field string) error {
	if d.After(dayOf(time.Now(), loc).AddDate(0, 0, 1)) {
		return fieldErr(field, "Tanggal tidak boleh lebih dari 1 hari ke depan")
	}
	return nil
}

// ---- donatur ----

func toDonor(r db.MasjidDonor) api.Donor {
	return api.Donor{Address: ptrNonEmpty(r.Address), CreatedAt: r.CreatedAt, Email: ptrNonEmpty(r.Email), Id: r.ID, IsAnonymous: r.IsAnonymous,
		Name: r.Name, Notes: ptrNonEmpty(r.Notes), Phone: ptrNonEmpty(r.Phone), UpdatedAt: r.UpdatedAt}
}

func donorAudit(d api.Donor) map[string]any {
	return map[string]any{"name": d.Name, "phone": d.Phone, "email": d.Email, "address": d.Address, "is_anonymous": d.IsAnonymous, "notes": d.Notes}
}

// ListDonors daftar donatur (kontak donatur anonim dikosongkan untuk peran tanpa hak).
func (s *Service) ListDonors(ctx context.Context, c pauth.Claims, p api.ListDonorsParams, page, limit int) ([]api.Donor, int64, error) {
	sortKey := deref(p.Sort)
	if !donorSort[sortKey] {
		return nil, 0, httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan name atau created_at"})
	}
	q := qParam(p.Q)
	total, err := s.d.Q.CountDonors(ctx, db.CountDonorsParams{OrgID: c.OrgID, Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListDonors(ctx, db.ListDonorsParams{OrgID: c.OrgID, Q: q, Sort: sortKey, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, 0, err
	}
	out := make([]api.Donor, len(rows))
	for i, r := range rows {
		out[i] = maskDonor(c.Role, toDonor(r))
	}
	return out, total, nil
}

// GetDonor detail donatur.
func (s *Service) GetDonor(ctx context.Context, c pauth.Claims, id uuid.UUID) (api.Donor, error) {
	r, err := s.d.Q.GetDonor(ctx, db.GetDonorParams{OrgID: c.OrgID, ID: id})
	if err != nil {
		return api.Donor{}, err
	}
	return maskDonor(c.Role, toDonor(r)), nil
}

// CreateDonor membuat donatur.
func (s *Service) CreateDonor(ctx context.Context, c pauth.Claims, req api.CreateDonorRequest) (api.Donor, error) {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return api.Donor{}, fieldErr("name", "Wajib diisi")
	}
	email := ""
	if req.Email != nil {
		email = string(*req.Email)
	}
	var out api.Donor
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		r, err := q.CreateDonor(ctx, db.CreateDonorParams{OrgID: c.OrgID, Name: name, Phone: strings.TrimSpace(deref(req.Phone)), Email: email,
			Address: strings.TrimSpace(deref(req.Address)), IsAnonymous: req.IsAnonymous != nil && *req.IsAnonymous, Notes: strings.TrimSpace(deref(req.Notes))})
		if err != nil {
			return err
		}
		out = toDonor(r)
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "donor", EntityID: r.ID, Summary: "Menambah donatur " + r.Name, Changes: donorAudit(out)})
	})
	return out, err
}

// UpdateDonor mengubah donatur (field nil = tidak diubah).
func (s *Service) UpdateDonor(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateDonorRequest) (api.Donor, error) {
	var out api.Donor
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetDonorForUpdate(ctx, db.GetDonorForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		p := db.UpdateDonorParams{OrgID: c.OrgID, ID: id, Phone: trimPtr(req.Phone), Address: trimPtr(req.Address), Notes: trimPtr(req.Notes), IsAnonymous: req.IsAnonymous}
		if req.Name != nil {
			n := strings.TrimSpace(*req.Name)
			if n == "" {
				return fieldErr("name", "Tidak boleh kosong")
			}
			p.Name = &n
		}
		if req.Email != nil {
			e := string(*req.Email)
			p.Email = &e
		}
		r, err := q.UpdateDonor(ctx, p)
		if err != nil {
			return err
		}
		out = toDonor(r)
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "donor", EntityID: id, Summary: "Mengubah donatur " + r.Name,
			Changes: audit.Diff(donorAudit(toDonor(cur)), donorAudit(out))})
	})
	return out, err
}

// DeleteDonor soft delete; ditolak (409) bila masih punya donasi pending.
func (s *Service) DeleteDonor(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetDonorForUpdate(ctx, db.GetDonorForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		n, err := q.CountPendingDonationsOfDonor(ctx, db.CountPendingDonationsOfDonorParams{OrgID: c.OrgID, DonorID: &id})
		if err != nil {
			return err
		}
		if n > 0 {
			return httpx.Conflict(fmt.Sprintf("Donatur masih memiliki %d donasi yang menunggu konfirmasi", n))
		}
		if _, err := q.SoftDeleteDonor(ctx, db.SoftDeleteDonorParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "donor", EntityID: id, Summary: "Menghapus donatur " + cur.Name})
	})
}

// ---- donasi ----

func toDonation(r db.MasjidDonation) api.Donation {
	return api.Donation{Amount: r.Amount, CashTransactionId: r.CashTransactionID, CreatedAt: r.CreatedAt, DonorId: r.DonorID, DonorName: r.DonorName,
		DueOn: apiDatePtr(r.DueOn), Id: r.ID, IsAnonymous: r.IsAnonymous, Method: api.DonationMethod(r.Method), Note: ptrNonEmpty(r.Note), PlanId: r.PlanID,
		Purpose: api.DonationPurpose(r.Purpose), ReceiptNo: r.ReceiptNo, ReceivedOn: apiDatePtr(r.ReceivedOn), Status: api.DonationStatus(r.Status), UpdatedAt: r.UpdatedAt}
}

func donationAudit(d api.Donation) map[string]any {
	var recv, due *string
	if d.ReceivedOn != nil {
		v := d.ReceivedOn.Format("2006-01-02")
		recv = &v
	}
	if d.DueOn != nil {
		v := d.DueOn.Format("2006-01-02")
		due = &v
	}
	return map[string]any{"donor_id": d.DonorId, "donor_name": d.DonorName, "amount": d.Amount, "status": d.Status, "received_on": recv, "due_on": due,
		"method": d.Method, "purpose": d.Purpose, "is_anonymous": d.IsAnonymous, "receipt_no": d.ReceiptNo, "note": d.Note}
}

func cashDescription(r db.MasjidDonation) string {
	who := r.DonorName
	if r.IsAnonymous || strings.TrimSpace(who) == "" {
		who = anonymousName
	}
	return fmt.Sprintf("Donasi %s dari %s", strings.ToLower(purposeLabels[r.Purpose]), who)
}

// ListDonations daftar donasi (nama disamarkan sesuai peran).
func (s *Service) ListDonations(ctx context.Context, c pauth.Claims, p api.ListDonationsParams, page, limit int) ([]api.Donation, int64, error) {
	sortKey := deref(p.Sort)
	if !donationSort[sortKey] {
		return nil, 0, httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan amount atau received_on"})
	}
	if p.From != nil && p.To != nil && p.To.Before(p.From.Time) {
		return nil, 0, fieldErr("to", "to tidak boleh sebelum from")
	}
	var status, purpose *string
	if p.Status != nil {
		v := string(*p.Status)
		status = &v
	}
	if p.Purpose != nil {
		v := string(*p.Purpose)
		purpose = &v
	}
	total, err := s.d.Q.CountDonations(ctx, db.CountDonationsParams{OrgID: c.OrgID, Status: status, Purpose: purpose, DonorID: p.DonorId,
		FromDate: pgDatePtr(p.From), ToDate: pgDatePtr(p.To), Q: qParam(p.Q)})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListDonations(ctx, db.ListDonationsParams{OrgID: c.OrgID, Status: status, Purpose: purpose, DonorID: p.DonorId,
		FromDate: pgDatePtr(p.From), ToDate: pgDatePtr(p.To), Q: qParam(p.Q), Sort: sortKey, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, 0, err
	}
	out := make([]api.Donation, len(rows))
	for i, r := range rows {
		out[i] = maskDonation(c.Role, toDonation(r))
	}
	return out, total, nil
}

// GetDonation detail donasi.
func (s *Service) GetDonation(ctx context.Context, c pauth.Claims, id uuid.UUID) (api.Donation, error) {
	r, err := s.d.Q.GetDonation(ctx, db.GetDonationParams{OrgID: c.OrgID, ID: id})
	if err != nil {
		return api.Donation{}, err
	}
	return maskDonation(c.Role, toDonation(r)), nil
}

// receive: buat transaksi kas, nomor kwitansi, lalu tandai donasi received; semua di tx pemanggil.
func (s *Service) receive(ctx context.Context, tx pgx.Tx, q *db.Queries, c pauth.Claims, row db.MasjidDonation, receivedOn time.Time) (db.MasjidDonation, error) {
	cashID, err := s.kas.CreateFromDonation(ctx, tx, kas.DonationCash{OrgID: c.OrgID, DonationID: row.ID, ActorID: c.UserID, OccurredOn: receivedOn,
		Amount: row.Amount, Category: purposeCategory[row.Purpose], Description: cashDescription(row)})
	if err != nil {
		return row, err
	}
	n, err := seq.Next(ctx, tx, c.OrgID, receiptScope, strconv.Itoa(receivedOn.Year()))
	if err != nil {
		return row, err
	}
	no, err := seq.FormatNumber(receiptFormat, n, seq.NumberCtx{Date: receivedOn})
	if err != nil {
		return row, err
	}
	return q.MarkDonationReceived(ctx, db.MarkDonationReceivedParams{OrgID: c.OrgID, ID: row.ID, ReceivedOn: pgDate(receivedOn), ReceiptNo: &no, CashTransactionID: &cashID})
}

// CreateDonation mencatat donasi; dengan received_on langsung diterima (kas + kwitansi atomik).
func (s *Service) CreateDonation(ctx context.Context, c pauth.Claims, req api.CreateDonationRequest) (api.Donation, error) {
	if req.Amount <= 0 {
		return api.Donation{}, fieldErr("amount", "Jumlah harus lebih dari 0")
	}
	loc := orgLoc(ctx, s.d.Q, c.OrgID)
	if req.ReceivedOn != nil {
		if err := checkNotFuture(req.ReceivedOn.Time, loc, "received_on"); err != nil {
			return api.Donation{}, err
		}
	}
	var out api.Donation
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		name := strings.TrimSpace(deref(req.DonorName))
		anon := false
		if req.DonorId != nil {
			dn, err := q.GetDonor(ctx, db.GetDonorParams{OrgID: c.OrgID, ID: *req.DonorId})
			if errors.Is(err, pgx.ErrNoRows) {
				return fieldErr("donor_id", "Donatur tidak ditemukan")
			}
			if err != nil {
				return err
			}
			if name == "" {
				name = dn.Name
			}
			anon = dn.IsAnonymous
		}
		if name == "" {
			return fieldErr("donor_name", "donor_id atau donor_name wajib diisi")
		}
		if req.IsAnonymous != nil {
			anon = *req.IsAnonymous
		}
		row, err := q.CreateDonation(ctx, db.CreateDonationParams{OrgID: c.OrgID, DonorID: req.DonorId, DonorName: name, Amount: req.Amount, DueOn: pgDatePtr(req.DueOn),
			Method: string(req.Method), Purpose: string(req.Purpose), IsAnonymous: anon, Note: strings.TrimSpace(deref(req.Note))})
		if err != nil {
			return err
		}
		if req.ReceivedOn != nil {
			if row, err = s.receive(ctx, tx, q, c, row, req.ReceivedOn.Time); err != nil {
				return err
			}
		}
		out = toDonation(row)
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "donation", EntityID: row.ID,
			Summary: fmt.Sprintf("Mencatat donasi %s Rp %d", row.Status, row.Amount), Changes: donationAudit(out)})
	})
	return maskDonation(c.Role, out), err
}

// ConfirmDonation pending -> received (received_on default hari ini zona org).
func (s *Service) ConfirmDonation(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.ConfirmDonationRequest) (api.Donation, error) {
	loc := orgLoc(ctx, s.d.Q, c.OrgID)
	on := dayOf(time.Now(), loc)
	if req.ReceivedOn != nil {
		on = req.ReceivedOn.Time
		if err := checkNotFuture(on, loc, "received_on"); err != nil {
			return api.Donation{}, err
		}
	}
	var out api.Donation
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetDonationForUpdate(ctx, db.GetDonationForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if cur.Status != statusPending {
			return httpx.InvalidState("Hanya donasi yang menunggu konfirmasi yang dapat dikonfirmasi")
		}
		row, err := s.receive(ctx, tx, q, c, cur, on)
		if err != nil {
			return err
		}
		out = toDonation(row)
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Confirm, EntityType: "donation", EntityID: id, Summary: "Mengonfirmasi donasi diterima, kwitansi " + deref(row.ReceiptNo),
			Changes: audit.Diff(donationAudit(toDonation(cur)), donationAudit(out))})
	})
	return maskDonation(c.Role, out), err
}

// CancelDonation membatalkan donasi pending.
func (s *Service) CancelDonation(ctx context.Context, c pauth.Claims, id uuid.UUID) (api.Donation, error) {
	var out api.Donation
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetDonationForUpdate(ctx, db.GetDonationForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if cur.Status != statusPending {
			return httpx.InvalidState("Hanya donasi yang menunggu konfirmasi yang dapat dibatalkan")
		}
		row, err := q.MarkDonationCancelled(ctx, db.MarkDonationCancelledParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		out = toDonation(row)
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Cancel, EntityType: "donation", EntityID: id, Summary: "Membatalkan donasi",
			Changes: audit.Diff(donationAudit(toDonation(cur)), donationAudit(out))})
	})
	return maskDonation(c.Role, out), err
}

// UpdateDonation mengubah donasi; pada donasi received transaksi kas disinkronkan di tx yang sama.
func (s *Service) UpdateDonation(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateDonationRequest) (api.Donation, error) {
	loc := orgLoc(ctx, s.d.Q, c.OrgID)
	if req.Amount != nil && *req.Amount <= 0 {
		return api.Donation{}, fieldErr("amount", "Jumlah harus lebih dari 0")
	}
	var out api.Donation
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetDonationForUpdate(ctx, db.GetDonationForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if cur.Status == statusCancel {
			return httpx.InvalidState("Donasi yang dibatalkan tidak dapat diubah")
		}
		p := db.UpdateDonationParams{OrgID: c.OrgID, ID: id, Amount: req.Amount, DonorID: req.DonorId, IsAnonymous: req.IsAnonymous,
			DueOn: pgDatePtr(req.DueOn), Note: trimPtr(req.Note)}
		if req.Method != nil {
			m := string(*req.Method)
			p.Method = &m
		}
		if req.Purpose != nil {
			pu := string(*req.Purpose)
			p.Purpose = &pu
		}
		if req.ReceivedOn != nil {
			if cur.Status != statusReceived {
				return fieldErr("received_on", "Gunakan konfirmasi untuk menerima donasi yang masih menunggu")
			}
			if err := checkNotFuture(req.ReceivedOn.Time, loc, "received_on"); err != nil {
				return err
			}
			p.ReceivedOn = pgDate(req.ReceivedOn.Time)
		}
		if n := trimPtr(req.DonorName); n != nil && *n != "" {
			p.DonorName = n
		}
		if req.DonorId != nil {
			dn, err := q.GetDonor(ctx, db.GetDonorParams{OrgID: c.OrgID, ID: *req.DonorId})
			if errors.Is(err, pgx.ErrNoRows) {
				return fieldErr("donor_id", "Donatur tidak ditemukan")
			}
			if err != nil {
				return err
			}
			if p.DonorName == nil {
				p.DonorName = &dn.Name
			}
		}
		row, err := q.UpdateDonation(ctx, p)
		if err != nil {
			return err
		}
		if row.Status == statusReceived {
			if err := s.kas.UpdateFromDonation(ctx, tx, kas.DonationCash{OrgID: c.OrgID, DonationID: id, OccurredOn: row.ReceivedOn.Time, Amount: row.Amount,
				Category: purposeCategory[row.Purpose], Description: cashDescription(row)}); err != nil {
				return err
			}
		}
		out = toDonation(row)
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "donation", EntityID: id, Summary: "Mengubah donasi",
			Changes: audit.Diff(donationAudit(toDonation(cur)), donationAudit(out))})
	})
	return maskDonation(c.Role, out), err
}

// DeleteDonation soft delete donasi beserta transaksi kas terkait; nomor kwitansi tidak dipakai ulang.
func (s *Service) DeleteDonation(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetDonationForUpdate(ctx, db.GetDonationForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if err := s.kas.DeleteFromDonation(ctx, tx, c.OrgID, id); err != nil {
			return err
		}
		if _, err := q.SoftDeleteDonation(ctx, db.SoftDeleteDonationParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "donation", EntityID: id,
			Summary: fmt.Sprintf("Menghapus donasi Rp %d", cur.Amount), Changes: donationAudit(toDonation(cur))})
	})
}
