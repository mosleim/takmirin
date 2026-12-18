package dashboard

import (
	"context"
	"time"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/dashboard/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/rbac"
)

// Service merakit blok beranda; setiap blok hanya diisi bila role berhak (dan modul aktif).
type Service struct {
	d   *app.Deps
	Now func() time.Time
}

// NewService membuat service dashboard.
func NewService(d *app.Deps) *Service { return &Service{d: d, Now: time.Now} }

const upcomingWindow = 7 * 24 * time.Hour

// Get mengisi blok sesuai permission & modul masjid. Blok yang tidak berhak dibiarkan nil (field tidak ada).
func (s *Service) Get(ctx context.Context, c pauth.Claims) (api.DashboardData, error) {
	var out api.DashboardData
	q := s.d.Q
	now := s.Now()

	if rbac.Can(c.Role, "letters_in:read") {
		n, err := q.DashLettersInNew(ctx, c.OrgID)
		if err != nil {
			return out, err
		}
		v := int(n)
		out.LettersInNew = &v
	}
	if rbac.Can(c.Role, "letters_out:review") {
		n, err := q.DashLettersOutPendingReview(ctx, c.OrgID)
		if err != nil {
			return out, err
		}
		v := int(n)
		out.LettersOutPendingReview = &v
	}
	if rbac.Can(c.Role, "documents:sign") {
		n, err := q.DashMyPendingSignatures(ctx, db.DashMyPendingSignaturesParams{OrgID: c.OrgID, UserID: c.UserID})
		if err != nil {
			return out, err
		}
		v := int(n)
		out.MyPendingSignatures = &v
	}
	// /dispositions/mine berizin "authenticated": jumlah disposisi milik sendiri tersedia untuk semua role.
	n, err := q.DashMyPendingDispositions(ctx, db.DashMyPendingDispositionsParams{OrgID: c.OrgID, UserID: c.UserID})
	if err != nil {
		return out, err
	}
	pd := int(n)
	out.MyPendingDispositions = &pd

	masjid, err := s.d.Modules.Enabled(ctx, c.OrgID, "masjid")
	if err != nil {
		return out, err
	}
	if masjid && rbac.Can(c.Role, "schedule:read") {
		rows, err := q.DashUpcomingSchedules(ctx, db.DashUpcomingSchedulesParams{OrgID: c.OrgID, FromTs: now, ToTs: now.Add(upcomingWindow)})
		if err != nil {
			return out, err
		}
		list := make([]api.DashboardSchedule, 0, len(rows))
		for _, r := range rows {
			var name *string
			if r.AssigneeName != "" {
				n := r.AssigneeName
				name = &n
			}
			list = append(list, api.DashboardSchedule{Id: r.ID, StartsAt: r.StartsAt, Kind: api.ScheduleKind(r.Kind),
				Prayer: api.SchedulePrayer(r.Prayer), AssigneeName: name})
		}
		out.UpcomingSchedules = &list
	}
	if masjid && rbac.Can(c.Role, "kajian:read") {
		rows, err := q.DashUpcomingKajian(ctx, db.DashUpcomingKajianParams{OrgID: c.OrgID, FromTs: now})
		if err != nil {
			return out, err
		}
		list := make([]api.DashboardKajian, 0, len(rows))
		for _, r := range rows {
			list = append(list, api.DashboardKajian{Id: r.ID, Title: r.Title, SpeakerName: r.SpeakerName, StartsAt: r.StartsAt})
		}
		out.UpcomingKajian = &list
	}
	if masjid && rbac.Can(c.Role, "kas:read") {
		b, err := q.DashCashBalance(ctx, c.OrgID)
		if err != nil {
			return out, err
		}
		out.CashBalance = &b
	}
	if rbac.Can(c.Role, "audit:read") {
		rows, err := q.DashRecentActivity(ctx, c.OrgID)
		if err != nil {
			return out, err
		}
		list := make([]api.DashboardActivity, 0, len(rows))
		for _, r := range rows {
			list = append(list, api.DashboardActivity{Id: r.ID, ActorName: r.ActorName, Action: api.AuditAction(r.Action),
				EntityType: r.EntityType, Summary: r.Summary, CreatedAt: r.CreatedAt})
		}
		out.RecentActivity = &list
	}
	return out, nil
}
