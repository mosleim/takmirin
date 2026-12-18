package donors

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/donors/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/notify"
	"github.com/takmirin/api/internal/platform/worker"
)

const (
	maxPendingPerPlan = 12
	notifTypePlans    = "donation_plans"
	notifLink         = "/donasi"
)

// PlansJob membuat donasi pending dari donasi rutin (tiap jam; idempoten lewat unique(plan_id, due_on)).
func PlansJob(d *app.Deps) worker.Job {
	return worker.Job{Name: "donors.plans", Every: time.Hour, Run: NewService(d).RunPlans}
}

func planDB(p db.GetDonationPlanRow) db.MasjidDonationPlan {
	return db.MasjidDonationPlan{ID: p.ID, OrgID: p.OrgID, DonorID: p.DonorID, Amount: p.Amount, Frequency: p.Frequency, DayOfWeek: p.DayOfWeek,
		DayOfMonth: p.DayOfMonth, StartOn: p.StartOn, EndOn: p.EndOn, Purpose: p.Purpose, IsActive: p.IsActive, LastGeneratedOn: p.LastGeneratedOn,
		CreatedAt: p.CreatedAt, UpdatedAt: p.UpdatedAt}
}

func toPlan(p db.MasjidDonationPlan, donorName string) api.DonationPlan {
	var dow, dom *int
	if p.DayOfWeek != nil {
		v := int(*p.DayOfWeek)
		dow = &v
	}
	if p.DayOfMonth != nil {
		v := int(*p.DayOfMonth)
		dom = &v
	}
	purpose := p.Purpose
	return api.DonationPlan{Amount: p.Amount, CreatedAt: p.CreatedAt, DayOfMonth: dom, DayOfWeek: dow, DonorId: p.DonorID, DonorName: &donorName,
		EndOn: apiDatePtr(p.EndOn), Frequency: api.PlanFrequency(p.Frequency), Id: p.ID, IsActive: p.IsActive, LastGeneratedOn: apiDatePtr(p.LastGeneratedOn),
		Purpose: &purpose, StartOn: *apiDatePtr(p.StartOn), UpdatedAt: p.UpdatedAt}
}

func planAudit(p db.MasjidDonationPlan) map[string]any {
	return map[string]any{"donor_id": p.DonorID, "amount": p.Amount, "frequency": p.Frequency, "day_of_week": p.DayOfWeek, "day_of_month": p.DayOfMonth,
		"start_on": p.StartOn.Time.Format("2006-01-02"), "end_on": apiDatePtr(p.EndOn), "purpose": p.Purpose, "is_active": p.IsActive}
}

func intPtr32(v *int) *int32 {
	if v == nil {
		return nil
	}
	x := int32(*v)
	return &x
}

// validatePlan memeriksa kombinasi frekuensi/hari dan rentang tanggal.
func validatePlan(p db.MasjidDonationPlan) error {
	if p.Amount <= 0 {
		return fieldErr("amount", "Jumlah harus lebih dari 0")
	}
	if _, ok := purposeCategory[p.Purpose]; !ok {
		return fieldErr("purpose", "Tujuan tidak valid")
	}
	switch p.Frequency {
	case "weekly":
		if p.DayOfWeek == nil || *p.DayOfWeek < 0 || *p.DayOfWeek > 6 {
			return fieldErr("day_of_week", "Wajib diisi 0-6 untuk donasi mingguan")
		}
		if p.DayOfMonth != nil {
			return fieldErr("day_of_month", "Tidak dipakai untuk donasi mingguan")
		}
	case "monthly":
		if p.DayOfMonth == nil || *p.DayOfMonth < 1 || *p.DayOfMonth > 28 {
			return fieldErr("day_of_month", "Wajib diisi 1-28 untuk donasi bulanan")
		}
		if p.DayOfWeek != nil {
			return fieldErr("day_of_week", "Tidak dipakai untuk donasi bulanan")
		}
	default:
		return fieldErr("frequency", "Frekuensi tidak valid")
	}
	if p.EndOn.Valid && p.EndOn.Time.Before(p.StartOn.Time) {
		return fieldErr("end_on", "end_on tidak boleh sebelum start_on")
	}
	return nil
}

func (s *Service) checkDonor(ctx context.Context, q *db.Queries, orgID, id uuid.UUID) error {
	if _, err := q.GetDonor(ctx, db.GetDonorParams{OrgID: orgID, ID: id}); errors.Is(err, pgx.ErrNoRows) {
		return fieldErr("donor_id", "Donatur tidak ditemukan")
	} else if err != nil {
		return err
	}
	return nil
}

func (s *Service) planView(ctx context.Context, q *db.Queries, role string, orgID, id uuid.UUID) (api.DonationPlan, error) {
	r, err := q.GetDonationPlan(ctx, db.GetDonationPlanParams{OrgID: orgID, ID: id})
	if err != nil {
		return api.DonationPlan{}, err
	}
	return maskPlan(role, toPlan(planDB(r), r.DonorName), r.DonorIsAnonymous), nil
}

// ListPlans daftar donasi rutin.
func (s *Service) ListPlans(ctx context.Context, c pauth.Claims, p api.ListDonationPlansParams, page, limit int) ([]api.DonationPlan, int64, error) {
	q := qParam(p.Q)
	total, err := s.d.Q.CountDonationPlans(ctx, db.CountDonationPlansParams{OrgID: c.OrgID, DonorID: p.DonorId, Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListDonationPlans(ctx, db.ListDonationPlansParams{OrgID: c.OrgID, DonorID: p.DonorId, Q: q, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, 0, err
	}
	out := make([]api.DonationPlan, len(rows))
	for i, r := range rows {
		pl := db.MasjidDonationPlan{ID: r.ID, OrgID: r.OrgID, DonorID: r.DonorID, Amount: r.Amount, Frequency: r.Frequency, DayOfWeek: r.DayOfWeek,
			DayOfMonth: r.DayOfMonth, StartOn: r.StartOn, EndOn: r.EndOn, Purpose: r.Purpose, IsActive: r.IsActive, LastGeneratedOn: r.LastGeneratedOn,
			CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt}
		out[i] = maskPlan(c.Role, toPlan(pl, r.DonorName), r.DonorIsAnonymous)
	}
	return out, total, nil
}

// CreatePlan membuat donasi rutin.
func (s *Service) CreatePlan(ctx context.Context, c pauth.Claims, req api.CreateDonationPlanRequest) (api.DonationPlan, error) {
	purpose := "infaq"
	if req.Purpose != nil && strings.TrimSpace(*req.Purpose) != "" {
		purpose = strings.TrimSpace(*req.Purpose)
	}
	cand := db.MasjidDonationPlan{DonorID: req.DonorId, Amount: req.Amount, Frequency: string(req.Frequency), DayOfWeek: intPtr32(req.DayOfWeek),
		DayOfMonth: intPtr32(req.DayOfMonth), StartOn: pgDate(req.StartOn.Time), EndOn: pgDatePtr(req.EndOn), Purpose: purpose, IsActive: req.IsActive == nil || *req.IsActive}
	if err := validatePlan(cand); err != nil {
		return api.DonationPlan{}, err
	}
	var out api.DonationPlan
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		if err := s.checkDonor(ctx, q, c.OrgID, req.DonorId); err != nil {
			return err
		}
		r, err := q.CreateDonationPlan(ctx, db.CreateDonationPlanParams{OrgID: c.OrgID, DonorID: cand.DonorID, Amount: cand.Amount, Frequency: cand.Frequency,
			DayOfWeek: cand.DayOfWeek, DayOfMonth: cand.DayOfMonth, StartOn: cand.StartOn, EndOn: cand.EndOn, Purpose: cand.Purpose, IsActive: cand.IsActive})
		if err != nil {
			return err
		}
		if out, err = s.planView(ctx, q, c.Role, c.OrgID, r.ID); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "donation_plan", EntityID: r.ID, Summary: "Membuat donasi rutin", Changes: planAudit(r)})
	})
	return out, err
}

// UpdatePlan mengubah donasi rutin (field nil = tidak diubah; kombinasi akhir divalidasi ulang).
func (s *Service) UpdatePlan(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateDonationPlanRequest) (api.DonationPlan, error) {
	var out api.DonationPlan
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetDonationPlanForUpdate(ctx, db.GetDonationPlanForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		n := cur
		if req.DonorId != nil {
			n.DonorID = *req.DonorId
		}
		if req.Amount != nil {
			n.Amount = *req.Amount
		}
		if req.Frequency != nil {
			n.Frequency = string(*req.Frequency)
			// hari yang tidak relevan dengan frekuensi baru dikosongkan kecuali dikirim eksplisit
			if n.Frequency == "weekly" {
				n.DayOfMonth = nil
			} else {
				n.DayOfWeek = nil
			}
		}
		if req.DayOfWeek != nil {
			n.DayOfWeek = intPtr32(req.DayOfWeek)
		}
		if req.DayOfMonth != nil {
			n.DayOfMonth = intPtr32(req.DayOfMonth)
		}
		if req.StartOn != nil {
			n.StartOn = pgDate(req.StartOn.Time)
		}
		if req.EndOn != nil {
			n.EndOn = pgDate(req.EndOn.Time)
		}
		if req.Purpose != nil && strings.TrimSpace(*req.Purpose) != "" {
			n.Purpose = strings.TrimSpace(*req.Purpose)
		}
		if req.IsActive != nil {
			n.IsActive = *req.IsActive
		}
		if err := validatePlan(n); err != nil {
			return err
		}
		if err := s.checkDonor(ctx, q, c.OrgID, n.DonorID); err != nil {
			return err
		}
		r, err := q.UpdateDonationPlan(ctx, db.UpdateDonationPlanParams{OrgID: c.OrgID, ID: id, DonorID: n.DonorID, Amount: n.Amount, Frequency: n.Frequency,
			DayOfWeek: n.DayOfWeek, DayOfMonth: n.DayOfMonth, StartOn: n.StartOn, EndOn: n.EndOn, Purpose: n.Purpose, IsActive: n.IsActive})
		if err != nil {
			return err
		}
		if out, err = s.planView(ctx, q, c.Role, c.OrgID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "donation_plan", EntityID: id, Summary: "Mengubah donasi rutin",
			Changes: audit.Diff(planAudit(cur), planAudit(r))})
	})
	return out, err
}

// DeletePlan soft delete donasi rutin (donasi yang sudah dibuat tetap ada).
func (s *Service) DeletePlan(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		if _, err := q.GetDonationPlanForUpdate(ctx, db.GetDonationPlanForUpdateParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		if _, err := q.SoftDeleteDonationPlan(ctx, db.SoftDeleteDonationPlanParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "donation_plan", EntityID: id, Summary: "Menghapus donasi rutin"})
	})
}

func planDue(p db.ListActivePlansForJobRow, d time.Time) bool {
	switch p.Frequency {
	case "weekly":
		return p.DayOfWeek != nil && int(d.Weekday()) == int(*p.DayOfWeek)
	case "monthly":
		return p.DayOfMonth != nil && d.Day() == int(*p.DayOfMonth)
	}
	return false
}

// RunPlans: untuk tiap org masjid, buat donasi pending untuk plan aktif yang jatuh tempo <= hari ini (zona org),
// dimulai dari last_generated_on/start_on, maksimal 12 pending per plan; lalu beri tahu semua bendahara (digabung per run).
func (s *Service) RunPlans(ctx context.Context, now time.Time) error {
	orgs, err := s.d.Q.ListMasjidOrgs(ctx)
	if err != nil {
		return err
	}
	var errs []error
	for _, o := range orgs {
		today := dayOf(now, orgLoc(ctx, s.d.Q, o.OrgID))
		err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
			plans, err := q.ListActivePlansForJob(ctx, db.ListActivePlansForJobParams{OrgID: o.OrgID, Today: pgDate(today)})
			if err != nil {
				return err
			}
			total := 0
			for _, p := range plans {
				created, err := s.generate(ctx, tx, q, o.OrgID, p, today)
				if err != nil {
					return err
				}
				total += created
			}
			if total == 0 {
				return nil
			}
			ids, err := q.ListActiveUserIDsByRole(ctx, db.ListActiveUserIDsByRoleParams{OrgID: o.OrgID, Role: "bendahara"})
			if err != nil {
				return err
			}
			for _, uid := range ids {
				if err := notify.Create(ctx, tx, notify.Notification{OrgID: o.OrgID, UserID: uid, Type: notifTypePlans,
					Title: fmt.Sprintf("%d donasi rutin menunggu konfirmasi", total), Body: "Konfirmasi donasi rutin yang sudah diterima.", Link: notifLink}); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			errs = append(errs, fmt.Errorf("org %s: %w", o.OrgID, err))
		}
	}
	return errors.Join(errs...)
}

func (s *Service) generate(ctx context.Context, tx pgx.Tx, q *db.Queries, orgID uuid.UUID, p db.ListActivePlansForJobRow, today time.Time) (int, error) {
	cursor := p.StartOn.Time
	if p.LastGeneratedOn.Valid {
		if next := p.LastGeneratedOn.Time.AddDate(0, 0, 1); next.After(cursor) {
			cursor = next
		}
	}
	end := today
	if p.EndOn.Valid && p.EndOn.Time.Before(end) {
		end = p.EndOn.Time
	}
	pending, err := q.CountPendingDonationsOfPlan(ctx, db.CountPendingDonationsOfPlanParams{OrgID: orgID, PlanID: &p.ID})
	if err != nil {
		return 0, err
	}
	created := 0
	var last time.Time
	for d := cursor; !d.After(end) && int(pending)+created < maxPendingPerPlan; d = d.AddDate(0, 0, 1) {
		if !planDue(p, d) {
			continue
		}
		n, err := q.CreatePlanDonation(ctx, db.CreatePlanDonationParams{OrgID: orgID, DonorID: &p.DonorID, DonorName: p.DonorName, Amount: p.Amount,
			DueOn: pgDate(d), Purpose: p.Purpose, IsAnonymous: p.DonorIsAnonymous, PlanID: &p.ID})
		if err != nil {
			return 0, err
		}
		created += int(n)
		last = d
	}
	if last.IsZero() {
		return 0, nil
	}
	if err := q.SetPlanLastGenerated(ctx, db.SetPlanLastGeneratedParams{OrgID: orgID, ID: p.ID, LastGeneratedOn: pgDate(last)}); err != nil {
		return 0, err
	}
	if created > 0 {
		err = audit.Record(ctx, tx, audit.Entry{Action: audit.Other, OrgID: orgID, EntityType: "donation_plan", EntityID: p.ID,
			Summary: fmt.Sprintf("Membuat %d donasi rutin menunggu konfirmasi", created)})
	}
	return created, err
}
