package structure

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/structure/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// maxDepth kedalaman maksimum pohon jabatan (akar = 1).
const maxDepth = 5

// Service aturan bisnis periode, jabatan, penugasan, dan bagan.
type Service struct{ d *app.Deps }

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d} }

func (s *Service) repo() repository { return repository{s.d.Q} }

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

func sortParam(p *string, allow ...string) (string, error) {
	if p == nil {
		return "", nil
	}
	for _, a := range allow {
		if *p == a {
			return *p, nil
		}
	}
	return "", httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan: " + strings.Join(allow, ", ")})
}

func fieldErr(field, msg string) *httpx.AppError {
	return httpx.Validation(msg, httpx.FieldError{Field: field, Message: msg})
}

// ---- periode

func toPeriod(p db.Period) api.Period {
	return api.Period{Id: p.ID, Name: p.Name, StartDate: apiDate(p.StartDate), EndDate: apiDate(p.EndDate),
		IsActive: p.IsActive, CreatedAt: p.CreatedAt, UpdatedAt: p.UpdatedAt}
}

func periodView(p db.Period) map[string]any {
	return map[string]any{"name": p.Name, "start_date": dateString(p.StartDate), "end_date": dateString(p.EndDate), "is_active": p.IsActive}
}

// ListPeriods daftar periode org.
func (s *Service) ListPeriods(ctx context.Context, orgID uuid.UUID, p api.ListPeriodsParams, page, limit int) ([]db.Period, int64, error) {
	sort, err := sortParam(p.Sort, "name", "-name", "start_date", "-start_date")
	if err != nil {
		return nil, 0, err
	}
	q := qParam(p.Q)
	total, err := s.repo().CountPeriods(ctx, db.CountPeriodsParams{OrgID: orgID, Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.repo().ListPeriods(ctx, db.ListPeriodsParams{OrgID: orgID, Q: q, Sort: sort, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	return rows, total, err
}

// GetPeriod satu periode.
func (s *Service) GetPeriod(ctx context.Context, orgID, id uuid.UUID) (db.Period, error) {
	return s.repo().GetPeriod(ctx, db.GetPeriodParams{OrgID: orgID, ID: id})
}

func checkRange(start, end time.Time) error {
	if end.Before(start) {
		return fieldErr("end_date", "Tanggal selesai tidak boleh sebelum tanggal mulai")
	}
	return nil
}

// CreatePeriod membuat periode (nonaktif).
func (s *Service) CreatePeriod(ctx context.Context, c pauth.Claims, req api.CreatePeriodRequest) (db.Period, error) {
	if err := checkRange(req.StartDate.Time, req.EndDate.Time); err != nil {
		return db.Period{}, err
	}
	var out db.Period
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		var err error
		out, err = repository{q}.CreatePeriod(ctx, db.CreatePeriodParams{OrgID: c.OrgID, Name: strings.TrimSpace(req.Name),
			StartDate: pgDate(req.StartDate), EndDate: pgDate(req.EndDate)})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "period", EntityID: out.ID,
			Summary: "Membuat periode " + out.Name, Changes: periodView(out)})
	})
	return out, err
}

// UpdatePeriod mengubah nama/tanggal periode.
func (s *Service) UpdatePeriod(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdatePeriodRequest) (db.Period, error) {
	var out db.Period
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.LockPeriod(ctx, db.LockPeriodParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		p := db.UpdatePeriodParams{OrgID: c.OrgID, ID: id, Name: old.Name, StartDate: old.StartDate, EndDate: old.EndDate}
		if req.Name != nil {
			p.Name = strings.TrimSpace(*req.Name)
		}
		if req.StartDate != nil {
			p.StartDate = pgDate(*req.StartDate)
		}
		if req.EndDate != nil {
			p.EndDate = pgDate(*req.EndDate)
		}
		if err := checkRange(p.StartDate.Time, p.EndDate.Time); err != nil {
			return err
		}
		out, err = repo.UpdatePeriod(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "period", EntityID: id,
			Summary: "Mengubah periode " + out.Name, Changes: audit.Diff(periodView(old), periodView(out))})
	})
	return out, err
}

// DeletePeriod soft delete; ditolak (409) bila periode masih punya jabatan.
func (s *Service) DeletePeriod(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.LockPeriod(ctx, db.LockPeriodParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		n, err := repo.CountPeriodPositions(ctx, db.CountPeriodPositionsParams{OrgID: c.OrgID, PeriodID: id})
		if err != nil {
			return err
		}
		if n > 0 {
			return httpx.Conflict("Periode masih memiliki jabatan; hapus jabatannya terlebih dahulu")
		}
		if _, err := repo.SoftDeletePeriod(ctx, db.SoftDeletePeriodParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "period", EntityID: id, Summary: "Menghapus periode " + old.Name})
	})
}

// ActivatePeriod mengaktifkan satu periode dan menonaktifkan yang lain dalam satu transaksi.
func (s *Service) ActivatePeriod(ctx context.Context, c pauth.Claims, id uuid.UUID) (db.Period, error) {
	var out db.Period
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		if _, err := repo.LockPeriod(ctx, db.LockPeriodParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		if err := repo.DeactivateOtherPeriods(ctx, db.DeactivateOtherPeriodsParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		var err error
		out, err = repo.SetPeriodActive(ctx, db.SetPeriodActiveParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Activate, EntityType: "period", EntityID: id,
			Summary: "Mengaktifkan periode " + out.Name, Changes: map[string]any{"is_active": true}})
	})
	return out, err
}

// ---- jabatan

func photoURL(id *uuid.UUID) *string {
	if id == nil {
		return nil
	}
	u := "/api/v1/files/" + id.String()
	return &u
}

func toPosition(p db.Position, holders []api.PositionHolder) api.Position {
	if holders == nil {
		holders = []api.PositionHolder{}
	}
	var desc *string
	if p.Description != "" {
		d := p.Description
		desc = &d
	}
	return api.Position{Id: p.ID, PeriodId: p.PeriodID, ParentId: p.ParentID, Title: p.Title, Description: desc,
		SortOrder: int(p.SortOrder), Category: api.PositionCategory(p.Category), Holders: holders}
}

func positionView(p db.Position) map[string]any {
	return map[string]any{"title": p.Title, "description": p.Description, "sort_order": p.SortOrder, "parent_id": p.ParentID, "category": p.Category}
}

// holdersByPosition mengelompokkan pemegang aktif satu periode per jabatan.
func (s *Service) holdersByPosition(ctx context.Context, orgID, periodID uuid.UUID) (map[uuid.UUID][]api.PositionHolder, error) {
	rows, err := s.repo().ListHoldersByPeriod(ctx, db.ListHoldersByPeriodParams{OrgID: orgID, PeriodID: periodID})
	if err != nil {
		return nil, err
	}
	out := map[uuid.UUID][]api.PositionHolder{}
	for _, h := range rows {
		out[h.PositionID] = append(out[h.PositionID], api.PositionHolder{AssignmentId: h.AssignmentID, MemberId: h.MemberID,
			FullName: h.FullName, Note: h.Note, SortOrder: int(h.SortOrder), PhotoUrl: photoURL(h.PhotoFileID),
			StartDate: apiDate(h.StartDate), EndDate: apiDatePtr(h.EndDate)})
	}
	return out, nil
}

// buildTree menyusun pohon bersarang dari daftar datar (urutan saudara mengikuti urutan masukan).
func buildTree(all []db.Position, holders map[uuid.UUID][]api.PositionHolder) []api.Position {
	byParent := map[uuid.UUID][]db.Position{}
	var roots []db.Position
	for _, p := range all {
		if p.ParentID == nil {
			roots = append(roots, p)
		} else {
			byParent[*p.ParentID] = append(byParent[*p.ParentID], p)
		}
	}
	var build func(p db.Position) api.Position
	build = func(p db.Position) api.Position {
		node := toPosition(p, holders[p.ID])
		kids := make([]api.Position, 0, len(byParent[p.ID]))
		for _, k := range byParent[p.ID] {
			kids = append(kids, build(k))
		}
		node.Children = &kids
		return node
	}
	out := make([]api.Position, 0, len(roots))
	for _, r := range roots {
		out = append(out, build(r))
	}
	return out
}

// resolvePeriod memakai period_id bila diberikan (404 bila bukan milik org), selain itu periode aktif.
func (s *Service) resolvePeriod(ctx context.Context, orgID uuid.UUID, periodID *uuid.UUID) (db.Period, error) {
	if periodID != nil {
		return s.repo().GetPeriod(ctx, db.GetPeriodParams{OrgID: orgID, ID: *periodID})
	}
	return s.repo().GetOrgActivePeriod(ctx, orgID)
}

// ListPositions daftar jabatan satu periode: pohon bersarang (tree=true) atau datar berurut sort_order.
func (s *Service) ListPositions(ctx context.Context, orgID uuid.UUID, p api.ListPositionsParams, page, limit int) ([]api.Position, httpx.Meta, error) {
	sort, err := sortParam(p.Sort, "title", "-title", "sort_order", "-sort_order")
	if err != nil {
		return nil, httpx.Meta{}, err
	}
	period, err := s.resolvePeriod(ctx, orgID, p.PeriodId)
	if errors.Is(err, pgx.ErrNoRows) && p.PeriodId == nil {
		return []api.Position{}, httpx.Meta{Page: 1, Limit: limit, Total: 0}, nil // belum ada periode aktif
	}
	if err != nil {
		return nil, httpx.Meta{}, err
	}
	holders, err := s.holdersByPosition(ctx, orgID, period.ID)
	if err != nil {
		return nil, httpx.Meta{}, err
	}
	if p.Tree != nil && *p.Tree {
		all, err := s.repo().ListPositionsByPeriod(ctx, db.ListPositionsByPeriodParams{OrgID: orgID, PeriodID: period.ID})
		if err != nil {
			return nil, httpx.Meta{}, err
		}
		return buildTree(all, holders), httpx.Meta{Page: 1, Limit: max(len(all), 1), Total: len(all)}, nil
	}
	q := qParam(p.Q)
	total, err := s.repo().CountPositionsPage(ctx, db.CountPositionsPageParams{OrgID: orgID, PeriodID: period.ID, Q: q})
	if err != nil {
		return nil, httpx.Meta{}, err
	}
	rows, err := s.repo().ListPositionsPage(ctx, db.ListPositionsPageParams{OrgID: orgID, PeriodID: period.ID, Q: q, Sort: sort,
		RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, httpx.Meta{}, err
	}
	out := make([]api.Position, len(rows))
	for i, r := range rows {
		out[i] = toPosition(r, holders[r.ID])
	}
	return out, httpx.Meta{Page: page, Limit: limit, Total: int(total)}, nil
}

// GetPosition satu jabatan beserta pemegang aktif.
func (s *Service) GetPosition(ctx context.Context, orgID, id uuid.UUID) (api.Position, error) {
	pos, err := s.repo().GetPosition(ctx, db.GetPositionParams{OrgID: orgID, ID: id})
	if err != nil {
		return api.Position{}, err
	}
	holders, err := s.holdersByPosition(ctx, orgID, pos.PeriodID)
	if err != nil {
		return api.Position{}, err
	}
	return toPosition(pos, holders[pos.ID]), nil
}

// depthOf kedalaman simpul (akar = 1); -1 bila rantai induk berputar.
func depthOf(parents map[uuid.UUID]*uuid.UUID, id uuid.UUID) int {
	d := 0
	seen := map[uuid.UUID]bool{}
	for cur := &id; cur != nil; cur = parents[*cur] {
		if seen[*cur] {
			return -1
		}
		seen[*cur] = true
		d++
	}
	return d
}

// height tinggi subpohon yang berakar di id (daun = 1).
func height(children map[uuid.UUID][]uuid.UUID, id uuid.UUID) int {
	h := 0
	for _, k := range children[id] {
		h = max(h, height(children, k))
	}
	return h + 1
}

// checkParent memvalidasi induk baru bagi simpul `self` (uuid.Nil = jabatan baru): satu periode, tanpa siklus, kedalaman <= maxDepth.
func (s *Service) checkParent(ctx context.Context, q *db.Queries, orgID, periodID, self uuid.UUID, parent *uuid.UUID) error {
	if parent == nil {
		return nil
	}
	repo := repository{q}
	par, err := repo.GetPosition(ctx, db.GetPositionParams{OrgID: orgID, ID: *parent})
	if errors.Is(err, pgx.ErrNoRows) {
		return fieldErr("parent_id", "Jabatan induk tidak ditemukan")
	}
	if err != nil {
		return err
	}
	if par.PeriodID != periodID {
		return fieldErr("parent_id", "Jabatan induk harus berada di periode yang sama")
	}
	all, err := repo.ListPositionsByPeriod(ctx, db.ListPositionsByPeriodParams{OrgID: orgID, PeriodID: periodID})
	if err != nil {
		return err
	}
	parents := make(map[uuid.UUID]*uuid.UUID, len(all))
	children := map[uuid.UUID][]uuid.UUID{}
	for _, p := range all {
		parents[p.ID] = p.ParentID
		if p.ParentID != nil {
			children[*p.ParentID] = append(children[*p.ParentID], p.ID)
		}
	}
	if self != uuid.Nil {
		for cur := parent; cur != nil; cur = parents[*cur] { // siklus: induk baru berada di dalam subpohon sendiri
			if *cur == self {
				return fieldErr("parent_id", "Jabatan tidak boleh menjadi turunan dari dirinya sendiri")
			}
		}
	}
	d := depthOf(parents, *parent)
	if d < 0 {
		return fieldErr("parent_id", "Rantai jabatan induk tidak valid")
	}
	h := 1
	if self != uuid.Nil {
		h = height(children, self)
	}
	if d+h > maxDepth {
		return fieldErr("parent_id", "Kedalaman jabatan maksimal 5 tingkat")
	}
	return nil
}

// checkCategory menolak kelompok di luar enum (Bind tidak memvalidasi enum).
func checkCategory(c api.PositionCategory) error {
	switch c {
	case api.Dewan, api.Harian, api.Seksi:
		return nil
	}
	return fieldErr("category", "Kelompok jabatan harus dewan, harian, atau seksi")
}

// CreatePosition membuat jabatan.
func (s *Service) CreatePosition(ctx context.Context, c pauth.Claims, req api.CreatePositionRequest) (api.Position, error) {
	var out db.Position
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		if _, err := repo.LockPeriod(ctx, db.LockPeriodParams{OrgID: c.OrgID, ID: req.PeriodId}); errors.Is(err, pgx.ErrNoRows) {
			return fieldErr("period_id", "Periode tidak ditemukan")
		} else if err != nil {
			return err
		}
		if err := s.checkParent(ctx, q, c.OrgID, req.PeriodId, uuid.Nil, req.ParentId); err != nil {
			return err
		}
		p := db.CreatePositionParams{OrgID: c.OrgID, PeriodID: req.PeriodId, ParentID: req.ParentId, Title: strings.TrimSpace(req.Title),
			Category: string(api.Harian)}
		if req.Category != nil {
			if err := checkCategory(*req.Category); err != nil {
				return err
			}
			p.Category = string(*req.Category)
		}
		if req.Description != nil {
			p.Description = strings.TrimSpace(*req.Description)
		}
		if req.SortOrder != nil {
			p.SortOrder = int32(*req.SortOrder)
		}
		var err error
		out, err = repo.CreatePosition(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "position", EntityID: out.ID,
			Summary: "Membuat jabatan " + out.Title, Changes: positionView(out)})
	})
	if err != nil {
		return api.Position{}, err
	}
	return toPosition(out, nil), nil
}

// UpdatePosition mengubah jabatan. parentSet=true berarti parent_id dikirim (null = pindah ke akar).
func (s *Service) UpdatePosition(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdatePositionRequest, parentSet bool) (api.Position, error) {
	var out db.Position
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.GetPosition(ctx, db.GetPositionParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if _, err := repo.LockPeriod(ctx, db.LockPeriodParams{OrgID: c.OrgID, ID: old.PeriodID}); err != nil {
			return err
		}
		p := db.UpdatePositionParams{OrgID: c.OrgID, ID: id, ParentID: old.ParentID, Title: old.Title, Description: old.Description, SortOrder: old.SortOrder, Category: old.Category}
		if parentSet {
			p.ParentID = req.ParentId
			if err := s.checkParent(ctx, q, c.OrgID, old.PeriodID, id, req.ParentId); err != nil {
				return err
			}
		}
		if req.Title != nil {
			p.Title = strings.TrimSpace(*req.Title)
		}
		if req.Description != nil {
			p.Description = strings.TrimSpace(*req.Description)
		}
		if req.SortOrder != nil {
			p.SortOrder = int32(*req.SortOrder)
		}
		if req.Category != nil {
			if err := checkCategory(*req.Category); err != nil {
				return err
			}
			p.Category = string(*req.Category)
		}
		out, err = repo.UpdatePosition(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "position", EntityID: id,
			Summary: "Mengubah jabatan " + out.Title, Changes: audit.Diff(positionView(old), positionView(out))})
	})
	if err != nil {
		return api.Position{}, err
	}
	return s.GetPosition(ctx, c.OrgID, out.ID)
}

// DeletePosition soft delete; 409 bila punya anak atau penugasan aktif.
func (s *Service) DeletePosition(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.GetPosition(ctx, db.GetPositionParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if _, err := repo.LockPeriod(ctx, db.LockPeriodParams{OrgID: c.OrgID, ID: old.PeriodID}); err != nil {
			return err
		}
		kids, err := repo.CountPositionChildren(ctx, db.CountPositionChildrenParams{OrgID: c.OrgID, ParentID: &id})
		if err != nil {
			return err
		}
		if kids > 0 {
			return httpx.Conflict("Jabatan masih memiliki jabatan turunan")
		}
		active, err := repo.CountPositionActiveAssignments(ctx, db.CountPositionActiveAssignmentsParams{OrgID: c.OrgID, PositionID: id})
		if err != nil {
			return err
		}
		if active > 0 {
			return httpx.Conflict("Jabatan masih memiliki pemegang aktif")
		}
		if _, err := repo.SoftDeletePosition(ctx, db.SoftDeletePositionParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "position", EntityID: id, Summary: "Menghapus jabatan " + old.Title})
	})
}

// ---- penugasan

func toAssignment(a db.PositionAssignment) api.Assignment {
	return api.Assignment{Id: a.ID, PositionId: a.PositionID, MemberId: a.MemberID, HolderName: a.HolderName,
		Note: a.Note, SortOrder: int(a.SortOrder), StartDate: apiDate(a.StartDate),
		EndDate: apiDatePtr(a.EndDate), CreatedAt: a.CreatedAt, UpdatedAt: a.UpdatedAt}
}

func assignmentView(a db.PositionAssignment) map[string]any {
	return map[string]any{"position_id": a.PositionID, "member_id": a.MemberID, "holder_name": a.HolderName, "note": a.Note,
		"sort_order": a.SortOrder, "start_date": dateString(a.StartDate), "end_date": dateString(a.EndDate)}
}

// cleanHolderName men-trim nama pemegang; skema hanya menolak string kosong, bukan yang berisi spasi saja.
func cleanHolderName(name string) (string, error) {
	if name = strings.TrimSpace(name); name == "" {
		return "", fieldErr("holder_name", "Nama wajib diisi")
	}
	return name, nil
}

// checkDuplicateHolder menolak (409) anggota atau nama yang masih menjabat pada jabatan yang sama.
func checkDuplicateHolder(ctx context.Context, repo repository, orgID, positionID uuid.UUID, memberID *uuid.UUID, name *string, exclude uuid.UUID) error {
	if name != nil {
		dup, err := repo.ActiveNameAssignmentExists(ctx, db.ActiveNameAssignmentExistsParams{OrgID: orgID, PositionID: positionID, HolderName: *name, ExcludeID: exclude})
		if err == nil && dup {
			return httpx.Conflict("Nama sudah menjabat pada jabatan ini")
		}
		return err
	}
	dup, err := repo.ActiveAssignmentExists(ctx, db.ActiveAssignmentExistsParams{OrgID: orgID, PositionID: positionID, MemberID: memberID, ExcludeID: exclude})
	if err == nil && dup {
		return httpx.Conflict("Anggota sudah menjabat pada jabatan ini")
	}
	return err
}

// isOpen true bila penugasan masih berlaku hari ini.
func isOpen(end *time.Time) bool {
	if end == nil {
		return true
	}
	y, m, d := time.Now().UTC().Date()
	return !end.Before(time.Date(y, m, d, 0, 0, 0, 0, time.UTC))
}

// CreateAssignment menetapkan anggota atau nama saja (tepat satu) pada jabatan. Satu orang boleh memegang
// banyak jabatan; penugasan aktif ganda pada jabatan yang sama ditolak (409).
func (s *Service) CreateAssignment(ctx context.Context, c pauth.Claims, positionID uuid.UUID, req api.CreateAssignmentRequest) (db.PositionAssignment, error) {
	var out db.PositionAssignment
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		if _, err := repo.GetPosition(ctx, db.GetPositionParams{OrgID: c.OrgID, ID: positionID}); err != nil {
			return err
		}
		p := db.CreateAssignmentParams{OrgID: c.OrgID, PositionID: positionID, MemberID: req.MemberId,
			StartDate: pgDate(req.StartDate), EndDate: pgDatePtr(req.EndDate)}
		switch {
		case req.MemberId != nil && req.HolderName != nil:
			return fieldErr("holder_name", "Isi anggota atau nama, tidak keduanya")
		case req.HolderName != nil:
			name, err := cleanHolderName(*req.HolderName)
			if err != nil {
				return err
			}
			p.HolderName = &name
		case req.MemberId != nil:
			ok, err := repo.MemberExists(ctx, db.MemberExistsParams{OrgID: c.OrgID, ID: *req.MemberId})
			if err != nil {
				return err
			}
			if !ok {
				return fieldErr("member_id", "Anggota tidak ditemukan")
			}
		default:
			return fieldErr("member_id", "Pilih anggota atau isi nama")
		}
		if req.EndDate != nil {
			if err := checkRange(req.StartDate.Time, req.EndDate.Time); err != nil {
				return err
			}
		}
		var end *time.Time
		if req.EndDate != nil {
			end = &req.EndDate.Time
		}
		if isOpen(end) {
			if err := checkDuplicateHolder(ctx, repo, c.OrgID, positionID, p.MemberID, p.HolderName, uuid.Nil); err != nil {
				return err
			}
		}
		if req.Note != nil {
			p.Note = strings.TrimSpace(*req.Note)
		}
		if req.SortOrder != nil {
			p.SortOrder = int32(*req.SortOrder)
		} else {
			next, err := repo.NextAssignmentOrder(ctx, db.NextAssignmentOrderParams{OrgID: c.OrgID, PositionID: positionID})
			if err != nil {
				return err
			}
			p.SortOrder = next
		}
		var err error
		out, err = repo.CreateAssignment(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "position_assignment", EntityID: out.ID,
			Summary: "Menetapkan pemegang jabatan", Changes: assignmentView(out)})
	})
	return out, err
}

// UpdateAssignment mengubah tanggal, keterangan, urutan, dan nama (khusus penetapan nama saja). endSet=true berarti end_date dikirim (null = berlaku kembali).
func (s *Service) UpdateAssignment(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateAssignmentRequest, endSet bool) (db.PositionAssignment, error) {
	var out db.PositionAssignment
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.GetAssignment(ctx, db.GetAssignmentParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		p := db.UpdateAssignmentParams{OrgID: c.OrgID, ID: id, HolderName: old.HolderName, Note: old.Note, SortOrder: old.SortOrder,
			StartDate: old.StartDate, EndDate: old.EndDate}
		if req.HolderName != nil {
			if old.HolderName == nil {
				return fieldErr("holder_name", "Penetapan anggota tidak bisa diberi nama lain")
			}
			name, err := cleanHolderName(*req.HolderName)
			if err != nil {
				return err
			}
			p.HolderName = &name
		}
		if req.Note != nil {
			p.Note = strings.TrimSpace(*req.Note)
		}
		if req.SortOrder != nil {
			p.SortOrder = int32(*req.SortOrder)
		}
		if req.StartDate != nil {
			p.StartDate = pgDate(*req.StartDate)
		}
		if endSet {
			p.EndDate = pgDatePtr(req.EndDate)
		}
		if p.EndDate.Valid {
			if err := checkRange(p.StartDate.Time, p.EndDate.Time); err != nil {
				return err
			}
		}
		var end *time.Time
		if p.EndDate.Valid {
			end = &p.EndDate.Time
		}
		if isOpen(end) {
			if err := checkDuplicateHolder(ctx, repo, c.OrgID, old.PositionID, old.MemberID, p.HolderName, id); err != nil {
				return err
			}
		}
		out, err = repo.UpdateAssignment(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "position_assignment", EntityID: id,
			Summary: "Mengubah penetapan jabatan", Changes: audit.Diff(assignmentView(old), assignmentView(out))})
	})
	return out, err
}

// DeleteAssignment soft delete penetapan.
func (s *Service) DeleteAssignment(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		old, err := repo.GetAssignment(ctx, db.GetAssignmentParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if _, err := repo.SoftDeleteAssignment(ctx, db.SoftDeleteAssignmentParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "position_assignment", EntityID: id,
			Summary: "Menghapus penetapan jabatan", Changes: assignmentView(old)})
	})
}

// ---- bagan

// OrgChart pohon jabatan + pemegang aktif. Tanpa period_id dipakai periode aktif (404 bila belum ada).
func (s *Service) OrgChart(ctx context.Context, orgID uuid.UUID, periodID *uuid.UUID) (api.OrgChart, error) {
	period, err := s.resolvePeriod(ctx, orgID, periodID)
	if errors.Is(err, pgx.ErrNoRows) && periodID == nil {
		return api.OrgChart{}, httpx.NotFound("Belum ada periode aktif")
	}
	if err != nil {
		return api.OrgChart{}, err
	}
	all, err := s.repo().ListPositionsByPeriod(ctx, db.ListPositionsByPeriodParams{OrgID: orgID, PeriodID: period.ID})
	if err != nil {
		return api.OrgChart{}, err
	}
	holders, err := s.holdersByPosition(ctx, orgID, period.ID)
	if err != nil {
		return api.OrgChart{}, err
	}
	return api.OrgChart{Period: toPeriod(period), Positions: buildTree(all, holders)}, nil
}
