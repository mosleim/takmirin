package schedule

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/schedule/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/notify"
)

const (
	codeScheduleConflict = "SCHEDULE_CONFLICT"
	maxRangeDays         = 62
	defaultTZ            = "Asia/Jakarta"
	notifLink            = "/jadwal"
	notifTypeH1          = "schedule_h1"
	notifTypeSwap        = "schedule_swap"
)

var (
	sortAllowlist = map[string]bool{"": true, "starts_at": true, "-starts_at": true}
	prayerLabels  = map[string]string{"subuh": "Subuh", "dzuhur": "Dzuhur", "ashar": "Ashar", "maghrib": "Maghrib", "isya": "Isya",
		"jumat": "Jumat", "tarawih": "Tarawih", "idul_fitri": "Idul Fitri", "idul_adha": "Idul Adha", "lainnya": "Lainnya"}
	kindLabels = map[string]string{"imam": "Imam", "khatib": "Khatib"}
	dayNames   = []string{"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"}
	monthNames = []string{"Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"}
)

// Service aturan bisnis jadwal imam & khatib.
type Service struct {
	d *app.Deps
	// Now sumber waktu (default time.Now); tes dapat menyuntikkan jam palsu.
	Now func() time.Time
}

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d, Now: time.Now} }

func ptrNonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func toSchedule(s db.MasjidSchedule, memberName *string) api.Schedule {
	return api.Schedule{
		AssigneeName: s.AssigneeName, CreatedAt: s.CreatedAt, EndsAt: s.EndsAt, Id: s.ID, Kind: api.ScheduleKind(s.Kind),
		MemberId: s.MemberID, MemberName: memberName, Notes: ptrNonEmpty(s.Notes), Prayer: api.SchedulePrayer(s.Prayer),
		StartsAt: s.StartsAt, Status: api.ScheduleStatus(s.Status), Topic: s.Topic, UpdatedAt: s.UpdatedAt,
	}
}

func auditView(s api.Schedule) map[string]any {
	return map[string]any{"starts_at": s.StartsAt, "ends_at": s.EndsAt, "kind": s.Kind, "prayer": s.Prayer, "member_id": s.MemberId,
		"assignee_name": s.AssigneeName, "topic": s.Topic, "notes": s.Notes, "status": s.Status}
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

func dayStart(t time.Time, loc *time.Location) time.Time {
	t = t.In(loc)
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, loc)
}

func conflict(detail string, id uuid.UUID) *httpx.AppError {
	e := httpx.NewAppError(http.StatusConflict, codeScheduleConflict, "Schedule conflict", detail)
	e.Errors = []httpx.FieldError{{Field: "conflict_schedule_id", Message: id.String()}}
	return e
}

func label(m map[string]string, k string) string {
	if v, ok := m[k]; ok {
		return v
	}
	return k
}

// fmtWhen: "Kamis, 19 Des 2026 12.00 WIB".
func fmtWhen(t time.Time, loc *time.Location) string {
	t = t.In(loc)
	return fmt.Sprintf("%s, %d %s %d %s", dayNames[t.Weekday()], t.Day(), monthNames[t.Month()-1], t.Year(), t.Format("15.04 MST"))
}

// lockDays mengunci (transaksi) tiap tanggal lokal yang disentuh slot agar pembuatan paralel diserialkan.
func lockDays(ctx context.Context, q *db.Queries, orgID uuid.UUID, loc *time.Location, startsAt, endsAt time.Time) error {
	keys := []string{orgID.String() + dayStart(startsAt, loc).Format("2006-01-02")}
	if k := orgID.String() + dayStart(endsAt, loc).Format("2006-01-02"); k != keys[0] {
		keys = append(keys, k)
	}
	sort.Strings(keys) // urutan tetap -> tanpa deadlock
	for _, k := range keys {
		if err := q.LockScheduleDay(ctx, k); err != nil {
			return err
		}
	}
	return nil
}

// checkConflicts: (a) slot sama terisi, (b) petugas sama punya jadwal prayer lain yang beririsan.
func checkConflicts(ctx context.Context, q *db.Queries, orgID, exclude uuid.UUID, startsAt, endsAt time.Time, kind, prayer string, memberID *uuid.UUID) error {
	slot, err := q.FindScheduleSlotConflict(ctx, db.FindScheduleSlotConflictParams{OrgID: orgID, StartsAt: startsAt, Kind: kind, Prayer: prayer, ExcludeID: exclude})
	if err == nil {
		who := slot.Assignee
		if who == "" {
			who = "petugas lain"
		}
		return conflict(fmt.Sprintf("Slot %s %s pada waktu tersebut sudah diisi oleh %s", label(kindLabels, kind), label(prayerLabels, prayer), who), slot.ID)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if memberID == nil {
		return nil
	}
	return checkMemberOverlap(ctx, q, orgID, exclude, startsAt, endsAt, prayer, memberID)
}

func checkMemberOverlap(ctx context.Context, q *db.Queries, orgID, exclude uuid.UUID, startsAt, endsAt time.Time, prayer string, memberID *uuid.UUID) error {
	o, err := q.FindScheduleMemberConflict(ctx, db.FindScheduleMemberConflictParams{OrgID: orgID, MemberID: memberID, Prayer: prayer, EndsAt: endsAt, StartsAt: startsAt, ExcludeID: exclude})
	if err == nil {
		return conflict(fmt.Sprintf("Petugas sudah bertugas sebagai %s %s pada rentang waktu yang beririsan", label(kindLabels, o.Kind), label(prayerLabels, o.Prayer)), o.ID)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	return err
}

// mapSlotViolation memetakan pelanggaran unique slot (jaring pengaman) ke SCHEDULE_CONFLICT.
func mapSlotViolation(err error) error {
	var pe *pgconn.PgError
	if errors.As(err, &pe) && pe.Code == "23505" && pe.ConstraintName == "masjid_schedules_slot_uq" {
		return httpx.NewAppError(http.StatusConflict, codeScheduleConflict, "Schedule conflict", "Slot pada waktu tersebut sudah diisi")
	}
	return err
}

// resolveAssignee memvalidasi petugas: anggota aktif org (member_id) atau nama bebas.
func resolveAssignee(ctx context.Context, q *db.Queries, orgID uuid.UUID, memberID *uuid.UUID, name *string, field string) (*uuid.UUID, *string, error) {
	if memberID != nil {
		if _, err := q.GetActiveMemberName(ctx, db.GetActiveMemberNameParams{OrgID: orgID, ID: *memberID}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, nil, httpx.Validation("Anggota tidak valid", httpx.FieldError{Field: field, Message: "Anggota tidak ditemukan atau tidak aktif"})
			}
			return nil, nil, err
		}
		return memberID, nil, nil
	}
	if name != nil {
		if n := strings.TrimSpace(*name); n != "" {
			return nil, &n, nil
		}
	}
	return nil, nil, httpx.Validation("Petugas wajib diisi", httpx.FieldError{Field: field, Message: "Isi anggota atau nama petugas"})
}

func validateRange(startsAt, endsAt time.Time) error {
	if !endsAt.After(startsAt) {
		return httpx.Validation("Rentang waktu tidak valid", httpx.FieldError{Field: "ends_at", Message: "Harus setelah starts_at"})
	}
	return nil
}

func (s *Service) view(ctx context.Context, q *db.Queries, orgID, id uuid.UUID) (api.Schedule, error) {
	r, err := q.GetSchedule(ctx, db.GetScheduleParams{OrgID: orgID, ID: id})
	if err != nil {
		return api.Schedule{}, err
	}
	return toSchedule(r.MasjidSchedule, r.MemberName), nil
}

// Create membuat slot jadwal.
func (s *Service) Create(ctx context.Context, c pauth.Claims, req api.CreateScheduleRequest) (api.Schedule, error) {
	if err := validateRange(req.StartsAt, req.EndsAt); err != nil {
		return api.Schedule{}, err
	}
	status := string(api.Scheduled)
	if req.Status != nil {
		status = string(*req.Status)
	}
	var out api.Schedule
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		memberID, name, err := resolveAssignee(ctx, q, c.OrgID, req.MemberId, req.AssigneeName, "member_id")
		if err != nil {
			return err
		}
		loc := orgLoc(ctx, q, c.OrgID)
		if err := lockDays(ctx, q, c.OrgID, loc, req.StartsAt, req.EndsAt); err != nil {
			return err
		}
		if status == string(api.Scheduled) {
			if err := checkConflicts(ctx, q, c.OrgID, uuid.Nil, req.StartsAt, req.EndsAt, string(req.Kind), string(req.Prayer), memberID); err != nil {
				return err
			}
		}
		row, err := q.CreateSchedule(ctx, db.CreateScheduleParams{OrgID: c.OrgID, StartsAt: req.StartsAt, EndsAt: req.EndsAt, Kind: string(req.Kind),
			Prayer: string(req.Prayer), MemberID: memberID, AssigneeName: name, Topic: req.Topic, Notes: strings.TrimSpace(deref(req.Notes)), Status: status})
		if err != nil {
			return mapSlotViolation(err)
		}
		if out, err = s.view(ctx, q, c.OrgID, row.ID); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "schedule", EntityID: row.ID,
			Summary: fmt.Sprintf("Membuat jadwal %s %s", label(kindLabels, row.Kind), label(prayerLabels, row.Prayer)), Changes: auditView(out)})
	})
	return out, err
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// Get satu jadwal.
func (s *Service) Get(ctx context.Context, orgID, id uuid.UUID) (api.Schedule, error) {
	return s.view(ctx, s.d.Q, orgID, id)
}

// Update mengubah jadwal. Petugas diganti sebagai pasangan (member_id, assignee_name) bila salah satunya dikirim.
func (s *Service) Update(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateScheduleRequest) (api.Schedule, error) {
	var out api.Schedule
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetScheduleForUpdate(ctx, db.GetScheduleForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		before, err := s.view(ctx, q, c.OrgID, id)
		if err != nil {
			return err
		}
		n := cur
		if req.StartsAt != nil {
			n.StartsAt = *req.StartsAt
		}
		if req.EndsAt != nil {
			n.EndsAt = *req.EndsAt
		}
		if req.Kind != nil {
			n.Kind = string(*req.Kind)
		}
		if req.Prayer != nil {
			n.Prayer = string(*req.Prayer)
		}
		if req.Status != nil {
			n.Status = string(*req.Status)
		}
		if req.Topic != nil {
			t := strings.TrimSpace(*req.Topic)
			n.Topic = ptrNonEmpty(t)
		}
		if req.Notes != nil {
			n.Notes = strings.TrimSpace(*req.Notes)
		}
		if err := validateRange(n.StartsAt, n.EndsAt); err != nil {
			return err
		}
		memberChanged := false
		if req.MemberId != nil || req.AssigneeName != nil {
			if n.MemberID, n.AssigneeName, err = resolveAssignee(ctx, q, c.OrgID, req.MemberId, req.AssigneeName, "member_id"); err != nil {
				return err
			}
			memberChanged = !sameMember(cur.MemberID, n.MemberID) || deref(cur.AssigneeName) != deref(n.AssigneeName)
		}
		loc := orgLoc(ctx, q, c.OrgID)
		if err := lockDays(ctx, q, c.OrgID, loc, n.StartsAt, n.EndsAt); err != nil {
			return err
		}
		if n.Status == string(api.Scheduled) {
			if err := checkConflicts(ctx, q, c.OrgID, id, n.StartsAt, n.EndsAt, n.Kind, n.Prayer, n.MemberID); err != nil {
				return err
			}
		}
		reset := (!n.StartsAt.Equal(cur.StartsAt) || memberChanged) && n.StartsAt.After(s.Now())
		row, err := q.UpdateSchedule(ctx, db.UpdateScheduleParams{OrgID: c.OrgID, ID: id, StartsAt: n.StartsAt, EndsAt: n.EndsAt, Kind: n.Kind, Prayer: n.Prayer,
			MemberID: n.MemberID, AssigneeName: n.AssigneeName, Topic: n.Topic, Notes: n.Notes, Status: n.Status, ResetH1: reset})
		if err != nil {
			return mapSlotViolation(err)
		}
		if out, err = s.view(ctx, q, c.OrgID, row.ID); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "schedule", EntityID: id,
			Summary: fmt.Sprintf("Mengubah jadwal %s %s", label(kindLabels, row.Kind), label(prayerLabels, row.Prayer)), Changes: audit.Diff(auditView(before), auditView(out))})
	})
	return out, err
}

func sameMember(a, b *uuid.UUID) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// Delete hapus (soft) jadwal.
func (s *Service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := s.view(ctx, q, c.OrgID, id)
		if err != nil {
			return err
		}
		if _, err := q.SoftDeleteSchedule(ctx, db.SoftDeleteScheduleParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "schedule", EntityID: id,
			Summary: fmt.Sprintf("Menghapus jadwal %s %s", label(kindLabels, string(cur.Kind)), label(prayerLabels, string(cur.Prayer))), Changes: auditView(cur)})
	})
}

func parseDate(t time.Time, loc *time.Location) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, loc)
}

// List jadwal dalam rentang tanggal lokal org (from..to inklusif, maks 62 hari).
func (s *Service) List(ctx context.Context, orgID uuid.UUID, p api.ListSchedulesParams, page, limit int) ([]api.Schedule, int64, error) {
	if p.From == nil || p.To == nil {
		return nil, 0, httpx.Validation("Rentang tanggal wajib diisi", httpx.FieldError{Field: "from", Message: "from dan to wajib diisi"})
	}
	sortKey := deref(p.Sort)
	if !sortAllowlist[sortKey] {
		return nil, 0, httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan starts_at atau -starts_at"})
	}
	loc := orgLoc(ctx, s.d.Q, orgID)
	from, to := parseDate(p.From.Time, loc), parseDate(p.To.Time, loc)
	if to.Before(from) {
		return nil, 0, httpx.Validation("Rentang tanggal tidak valid", httpx.FieldError{Field: "to", Message: "to tidak boleh sebelum from"})
	}
	if from.AddDate(0, 0, maxRangeDays).Before(to.AddDate(0, 0, 1)) {
		return nil, 0, httpx.Validation("Rentang terlalu panjang", httpx.FieldError{Field: "to", Message: "Maksimal 62 hari"})
	}
	var kind *string
	if p.Kind != nil {
		k := string(*p.Kind)
		kind = &k
	}
	var q *string
	if p.Q != nil && strings.TrimSpace(*p.Q) != "" {
		e := escapeLike(strings.TrimSpace(*p.Q))
		q = &e
	}
	var memberID *uuid.UUID
	if p.MemberId != nil {
		memberID = p.MemberId
	}
	toTs := to.AddDate(0, 0, 1)
	total, err := s.d.Q.CountSchedules(ctx, db.CountSchedulesParams{OrgID: orgID, FromTs: from, ToTs: toTs, Kind: kind, MemberID: memberID, Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListSchedules(ctx, db.ListSchedulesParams{OrgID: orgID, FromTs: from, ToTs: toTs, Kind: kind, MemberID: memberID, Q: q,
		Sort: sortKey, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, 0, err
	}
	out := make([]api.Schedule, len(rows))
	for i, r := range rows {
		out[i] = toSchedule(r.MasjidSchedule, r.MemberName)
	}
	return out, total, nil
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func monthRange(month string, loc *time.Location) (time.Time, time.Time, error) {
	m, err := time.ParseInLocation("2006-01", month, loc)
	if err != nil {
		return time.Time{}, time.Time{}, httpx.Validation("Bulan tidak valid", httpx.FieldError{Field: "month", Message: "Format YYYY-MM"})
	}
	return m, m.AddDate(0, 1, 0), nil
}

// Recap jumlah imam/khatib per petugas pada bulan (zona waktu org). Slot kosong tidak dihitung.
func (s *Service) Recap(ctx context.Context, orgID uuid.UUID, month string) (api.ScheduleRecap, error) {
	loc := orgLoc(ctx, s.d.Q, orgID)
	from, to, err := monthRange(month, loc)
	if err != nil {
		return api.ScheduleRecap{}, err
	}
	rows, err := s.d.Q.GetScheduleRecap(ctx, db.GetScheduleRecapParams{OrgID: orgID, FromTs: from, ToTs: to})
	if err != nil {
		return api.ScheduleRecap{}, err
	}
	items := make([]api.ScheduleRecapItem, len(rows))
	for i, r := range rows {
		items[i] = api.ScheduleRecapItem{MemberId: r.MemberID, Name: r.Name, ImamCount: int(r.ImamCount), KhatibCount: int(r.KhatibCount), Total: int(r.Total)}
	}
	return api.ScheduleRecap{Month: month, Items: items}, nil
}

// Swap mengganti petugas, mencatat riwayat, dan memberi tahu petugas lama dan baru.
func (s *Service) Swap(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.SwapScheduleRequest) (api.Schedule, error) {
	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		return api.Schedule{}, httpx.Validation("Alasan wajib diisi", httpx.FieldError{Field: "reason", Message: "Wajib diisi"})
	}
	var out api.Schedule
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		cur, err := q.GetScheduleForUpdate(ctx, db.GetScheduleForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if cur.Status == string(api.Cancelled) {
			return httpx.InvalidState("Jadwal sudah dibatalkan")
		}
		newMember, newName, err := resolveAssignee(ctx, q, c.OrgID, req.NewMemberId, req.NewAssigneeName, "new_member_id")
		if err != nil {
			return err
		}
		if sameMember(cur.MemberID, newMember) && deref(cur.AssigneeName) == deref(newName) {
			return httpx.Validation("Petugas baru sama dengan petugas saat ini", httpx.FieldError{Field: "new_member_id", Message: "Pilih petugas yang berbeda"})
		}
		loc := orgLoc(ctx, q, c.OrgID)
		if err := lockDays(ctx, q, c.OrgID, loc, cur.StartsAt, cur.EndsAt); err != nil {
			return err
		}
		if newMember != nil {
			if err := checkMemberOverlap(ctx, q, c.OrgID, id, cur.StartsAt, cur.EndsAt, cur.Prayer, newMember); err != nil {
				return err
			}
		}
		before, err := s.view(ctx, q, c.OrgID, id)
		if err != nil {
			return err
		}
		if _, err := q.UpdateSchedule(ctx, db.UpdateScheduleParams{OrgID: c.OrgID, ID: id, StartsAt: cur.StartsAt, EndsAt: cur.EndsAt, Kind: cur.Kind, Prayer: cur.Prayer,
			MemberID: newMember, AssigneeName: newName, Topic: cur.Topic, Notes: cur.Notes, Status: cur.Status, ResetH1: cur.StartsAt.After(s.Now())}); err != nil {
			return mapSlotViolation(err)
		}
		if _, err := q.CreateScheduleChange(ctx, db.CreateScheduleChangeParams{OrgID: c.OrgID, ScheduleID: id, FromMemberID: cur.MemberID, FromName: cur.AssigneeName,
			ToMemberID: newMember, ToName: newName, Reason: reason, ChangedBy: &c.UserID}); err != nil {
			return err
		}
		if out, err = s.view(ctx, q, c.OrgID, id); err != nil {
			return err
		}
		role := fmt.Sprintf("%s %s", label(kindLabels, cur.Kind), label(prayerLabels, cur.Prayer))
		when := fmtWhen(cur.StartsAt, loc)
		newWho := deref(out.MemberName)
		if newWho == "" {
			newWho = deref(out.AssigneeName)
		}
		if err := s.notifyMember(ctx, tx, q, c.OrgID, cur.MemberID, notify.Notification{Type: notifTypeSwap, Title: "Jadwal Anda dialihkan",
			Body: fmt.Sprintf("Tugas %s pada %s dialihkan ke %s. Alasan: %s", role, when, newWho, reason), Link: notifLink}); err != nil {
			return err
		}
		if err := s.notifyMember(ctx, tx, q, c.OrgID, newMember, notify.Notification{Type: notifTypeSwap, Title: "Anda dijadwalkan bertugas",
			Body: fmt.Sprintf("Anda bertugas sebagai %s pada %s.", role, when), Link: notifLink}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Swap, EntityType: "schedule", EntityID: id,
			Summary: "Menukar petugas jadwal " + role, Changes: map[string]any{"reason": reason, "from": auditView(before), "to": auditView(out)}})
	})
	return out, err
}

// notifyMember mengirim notifikasi ke akun user aktif milik anggota (bila ada).
func (s *Service) notifyMember(ctx context.Context, tx pgx.Tx, q *db.Queries, orgID uuid.UUID, memberID *uuid.UUID, n notify.Notification) error {
	if memberID == nil {
		return nil
	}
	uid, err := q.GetUserIDByMember(ctx, db.GetUserIDByMemberParams{OrgID: orgID, MemberID: memberID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	n.OrgID, n.UserID = orgID, uid
	return notify.Create(ctx, tx, n)
}

// PublicSchedules jadwal bulanan untuk halaman publik (tanpa kontak; petugas luar tampil assignee_name).
func (s *Service) PublicSchedules(ctx context.Context, orgSlug string, month *string) (api.PublicSchedules, error) {
	o, err := s.d.Q.GetPublicOrgBySlug(ctx, orgSlug)
	if err != nil {
		return api.PublicSchedules{}, err
	}
	if !slices.Contains(o.EnabledModules, "masjid") {
		return api.PublicSchedules{}, httpx.ModuleDisabled("masjid")
	}
	loc := orgLoc(ctx, s.d.Q, o.ID)
	m := s.Now().In(loc).Format("2006-01")
	if month != nil {
		m = *month
	}
	from, to, err := monthRange(m, loc)
	if err != nil {
		return api.PublicSchedules{}, err
	}
	rows, err := s.d.Q.ListPublicSchedules(ctx, db.ListPublicSchedulesParams{OrgID: o.ID, FromTs: from, ToTs: to})
	if err != nil {
		return api.PublicSchedules{}, err
	}
	items := make([]api.PublicScheduleItem, len(rows))
	for i, r := range rows {
		items[i] = api.PublicScheduleItem{AssigneeName: r.AssigneeName, EndsAt: r.EndsAt, Kind: api.ScheduleKind(r.Kind),
			Prayer: api.SchedulePrayer(r.Prayer), StartsAt: r.StartsAt, Topic: r.Topic}
	}
	return api.PublicSchedules{Month: m, Items: items}, nil
}
