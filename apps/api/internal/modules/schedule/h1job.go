package schedule

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/audit"
	"github.com/takmirin/api/internal/platform/notify"
	"github.com/takmirin/api/internal/platform/worker"
)

const h1Hour = 16 // jam lokal org paling awal pengingat H-1 dikirim

// H1Job pengingat H-1 untuk petugas jadwal (tiap 15 menit; idempoten lewat h1_notified_at).
func H1Job(d *app.Deps) worker.Job {
	return worker.Job{Name: "schedule.h1", Every: 15 * time.Minute, Run: NewService(d).RunH1}
}

// RunH1: untuk tiap org dengan modul masjid aktif, bila jam lokal >= 16.00, beri notifikasi ke petugas
// (anggota ber-akun user aktif) untuk jadwal `scheduled` yang mulai besok (tanggal lokal) dan belum diberi tahu.
func (s *Service) RunH1(ctx context.Context, now time.Time) error {
	orgs, err := s.d.Q.ListMasjidOrgs(ctx)
	if err != nil {
		return err
	}
	var errs []error
	for _, o := range orgs {
		loc := orgLoc(ctx, s.d.Q, o.OrgID)
		local := now.In(loc)
		if local.Hour() < h1Hour {
			continue
		}
		from := time.Date(local.Year(), local.Month(), local.Day()+1, 0, 0, 0, 0, loc)
		to := time.Date(local.Year(), local.Month(), local.Day()+2, 0, 0, 0, 0, loc)
		err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
			rows, err := q.ListSchedulesForH1(ctx, db.ListSchedulesForH1Params{OrgID: o.OrgID, FromTs: from, ToTs: to})
			if err != nil {
				return err
			}
			for _, r := range rows {
				uid, err := q.GetUserIDByMember(ctx, db.GetUserIDByMemberParams{OrgID: o.OrgID, MemberID: r.MemberID})
				if errors.Is(err, pgx.ErrNoRows) {
					continue // petugas tanpa akun aktif: tidak ada yang diberi tahu
				}
				if err != nil {
					return err
				}
				role := fmt.Sprintf("%s %s", label(kindLabels, r.Kind), label(prayerLabels, r.Prayer))
				if err := notify.Create(ctx, tx, notify.Notification{OrgID: o.OrgID, UserID: uid, Type: notifTypeH1,
					Title: fmt.Sprintf("Besok: %s — %s", role, r.StartsAt.In(loc).Format("15.04")),
					Body:  fmt.Sprintf("Anda bertugas sebagai %s pada %s.", role, fmtWhen(r.StartsAt, loc)), Link: notifLink}); err != nil {
					return err
				}
				if err := q.MarkScheduleH1Notified(ctx, db.MarkScheduleH1NotifiedParams{OrgID: o.OrgID, ID: r.ID, At: &now}); err != nil {
					return err
				}
				if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Other, OrgID: o.OrgID, EntityType: "schedule", EntityID: r.ID,
					Summary: "Pengingat H-1 jadwal " + role + " terkirim"}); err != nil {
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
