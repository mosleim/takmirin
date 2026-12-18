package lettersin

import (
	"context"
	"fmt"
	"io"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/files"
	"github.com/takmirin/api/internal/modules/lettersin/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/notify"
	"github.com/takmirin/api/internal/platform/rbac"
	"github.com/takmirin/api/internal/platform/seq"
)

const (
	agendaFormat   = "SM-{TAHUN}-{NOMOR:4}"
	maxAttachments = 10
)

// letterStatusOrder urutan siklus status surat; transisi hanya ke tetangga (maju/mundur satu langkah).
var letterStatusOrder = []string{"baru", "diproses", "didisposisi", "selesai", "arsip"}

// dispositionStatusOrder urutan status disposisi untuk penerima (hanya maju satu langkah).
var dispositionStatusOrder = []string{"pending", "dibaca", "selesai"}

var letterSort = map[string]bool{"received_date": true, "-received_date": true, "agenda_no": true}
var dispositionSort = map[string]bool{"created_at": true, "-created_at": true, "due_date": true, "-due_date": true}

// Service aturan bisnis surat masuk dan disposisi.
type Service struct {
	d     *app.Deps
	files *files.Service
}

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d, files: files.NewService(d)} }

// letterView surat beserta lampirannya.
type letterView struct {
	db.LettersIn
	Files []db.File
}

// escapeLike meloloskan wildcard LIKE agar pencarian bersifat literal.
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

func (s *Service) withFiles(ctx context.Context, orgID uuid.UUID, letters ...db.LettersIn) ([]letterView, error) {
	ids := make([]uuid.UUID, len(letters))
	for i, l := range letters {
		ids[i] = l.ID
	}
	att, err := repository{s.d.Q}.attachments(ctx, orgID, ids)
	if err != nil {
		return nil, err
	}
	out := make([]letterView, len(letters))
	for i, l := range letters {
		out[i] = letterView{l, att[l.ID]}
	}
	return out, nil
}

// List mengembalikan halaman surat masuk.
func (s *Service) List(ctx context.Context, orgID uuid.UUID, p api.ListLettersInParams, page, limit int) ([]letterView, int64, error) {
	sort, err := checkSort(p.Sort, letterSort, "received_date, -received_date, atau agenda_no")
	if err != nil {
		return nil, 0, err
	}
	var status, category *string
	if p.Status != nil {
		v := string(*p.Status)
		status = &v
	}
	if p.Category != nil {
		v := string(*p.Category)
		category = &v
	}
	var from, to *time.Time
	if p.From != nil {
		from = &p.From.Time
	}
	if p.To != nil {
		to = &p.To.Time
	}
	q := likeArg(p.Q)
	total, err := s.d.Q.CountLettersIn(ctx, db.CountLettersInParams{OrgID: orgID, Status: status, Category: category,
		DateFrom: pgDatePtr(from), DateTo: pgDatePtr(to), Q: q})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListLettersIn(ctx, db.ListLettersInParams{OrgID: orgID, Status: status, Category: category,
		DateFrom: pgDatePtr(from), DateTo: pgDatePtr(to), Q: q, Sort: sort, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, 0, err
	}
	out, err := s.withFiles(ctx, orgID, rows...)
	return out, total, err
}

// Get mengambil satu surat beserta lampiran.
func (s *Service) Get(ctx context.Context, orgID, id uuid.UUID) (letterView, error) {
	l, err := s.d.Q.GetLetterIn(ctx, db.GetLetterInParams{OrgID: orgID, ID: id})
	if err != nil {
		return letterView{}, err
	}
	v, err := s.withFiles(ctx, orgID, l)
	if err != nil {
		return letterView{}, err
	}
	return v[0], nil
}

// Create mencatat surat masuk dengan nomor agenda otomatis (per tahun tanggal terima).
func (s *Service) Create(ctx context.Context, c pauth.Claims, req api.CreateLetterInRequest) (letterView, error) {
	var l db.LettersIn
	received := req.ReceivedDate.Time
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		n, err := seq.Next(ctx, tx, c.OrgID, "letters_in", seq.PeriodKey("yearly", received))
		if err != nil {
			return err
		}
		agenda, err := seq.FormatNumber(agendaFormat, n, seq.NumberCtx{Date: received})
		if err != nil {
			return err
		}
		l, err = q.InsertLetterIn(ctx, db.InsertLetterInParams{OrgID: c.OrgID, AgendaNo: agenda, LetterNumber: deref(req.LetterNumber),
			Sender: strings.TrimSpace(req.Sender), Subject: strings.TrimSpace(req.Subject), LetterDate: pgDate(req.LetterDate.Time),
			ReceivedDate: pgDate(received), Category: string(req.Category), Summary: deref(req.Summary), CreatedBy: &c.UserID})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "letter_in", EntityID: l.ID,
			Summary: "Mencatat surat masuk " + l.AgendaNo, Changes: map[string]any{"agenda_no": l.AgendaNo, "subject": l.Subject, "sender": l.Sender}})
	})
	if err != nil {
		return letterView{}, err
	}
	return letterView{LettersIn: l}, nil
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// Update mengubah field surat (nilai kosong/absen = tidak diubah).
func (s *Service) Update(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateLetterInRequest) (letterView, error) {
	var out db.LettersIn
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		old, err := q.LockLetterIn(ctx, db.LockLetterInParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		p := db.UpdateLetterInParams{OrgID: c.OrgID, ID: id, LetterNumber: req.LetterNumber, Summary: req.Summary}
		if req.Sender != nil {
			v := strings.TrimSpace(*req.Sender)
			p.Sender = &v
		}
		if req.Subject != nil {
			v := strings.TrimSpace(*req.Subject)
			p.Subject = &v
		}
		if req.Category != nil {
			v := string(*req.Category)
			p.Category = &v
		}
		if req.LetterDate != nil {
			p.LetterDate = pgDate(req.LetterDate.Time)
		}
		if req.ReceivedDate != nil {
			p.ReceivedDate = pgDate(req.ReceivedDate.Time)
		}
		out, err = q.UpdateLetterIn(ctx, p)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "letter_in", EntityID: id,
			Summary: "Mengubah surat masuk " + out.AgendaNo, Changes: audit.Diff(old, out)})
	})
	if err != nil {
		return letterView{}, err
	}
	return s.Get(ctx, c.OrgID, id)
}

// Delete soft delete; ditolak (409) bila masih ada disposisi pending/dibaca.
func (s *Service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterIn(ctx, db.LockLetterInParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		open, err := q.CountOpenDispositions(ctx, db.CountOpenDispositionsParams{OrgID: c.OrgID, LetterInID: id})
		if err != nil {
			return err
		}
		if open > 0 {
			return httpx.Conflict("Surat masih memiliki disposisi yang belum selesai")
		}
		if _, err := q.SoftDeleteLetterIn(ctx, db.SoftDeleteLetterInParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "letter_in", EntityID: id, Summary: "Menghapus surat masuk " + l.AgendaNo})
	})
}

// SetStatus mengubah status; hanya ke langkah bersebelahan dalam siklus, dan tidak dapat mundur dari arsip.
func (s *Service) SetStatus(ctx context.Context, c pauth.Claims, id uuid.UUID, to string) (letterView, error) {
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterIn(ctx, db.LockLetterInParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		cur, next := slices.Index(letterStatusOrder, l.Status), slices.Index(letterStatusOrder, to)
		if next < 0 || cur < 0 || (next != cur+1 && !(next == cur-1 && l.Status != "arsip")) {
			return httpx.InvalidState(fmt.Sprintf("Status surat tidak dapat diubah dari %q ke %q", l.Status, to))
		}
		if _, err := q.SetLetterInStatus(ctx, db.SetLetterInStatusParams{OrgID: c.OrgID, ID: id, Status: to}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "letter_in", EntityID: id,
			Summary: "Mengubah status surat " + l.AgendaNo, Changes: map[string]any{"status": map[string]any{"from": l.Status, "to": to}}})
	})
	if err != nil {
		return letterView{}, err
	}
	return s.Get(ctx, c.OrgID, id)
}

func attachmentLimit() error {
	return httpx.Validation(fmt.Sprintf("Maksimal %d lampiran per surat", maxAttachments),
		httpx.FieldError{Field: "file", Message: fmt.Sprintf("Maksimal %d lampiran per surat", maxAttachments)})
}

// AddAttachment mengunggah berkas (purpose letter_attachment) lalu mengaitkannya ke surat.
func (s *Service) AddAttachment(ctx context.Context, c pauth.Claims, id uuid.UUID, filename string, data io.Reader) (letterView, error) {
	n, err := s.countAttachments(ctx, s.d.Q, c.OrgID, id)
	if err != nil {
		return letterView{}, err
	}
	if n >= maxAttachments {
		return letterView{}, attachmentLimit()
	}
	f, err := s.files.Upload(ctx, c, files.UploadInput{Purpose: "letter_attachment", Filename: filename, Data: data})
	if err != nil {
		return letterView{}, err
	}
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterIn(ctx, db.LockLetterInParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if n, err := s.countAttachments(ctx, q, c.OrgID, id); err != nil {
			return err
		} else if n >= maxAttachments {
			return attachmentLimit()
		}
		if err := q.InsertLetterInAttachment(ctx, db.InsertLetterInAttachmentParams{LetterInID: id, FileID: f.ID, OrgID: c.OrgID}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "letter_in", EntityID: id,
			Summary: "Menambah lampiran surat " + l.AgendaNo, Changes: map[string]any{"attachment_added": f.OriginalName}})
	})
	if err != nil {
		// berkas yatim: tandai terhapus (best effort)
		_, _ = s.d.Q.SoftDeleteFile(ctx, db.SoftDeleteFileParams{OrgID: c.OrgID, ID: f.ID})
		return letterView{}, err
	}
	return s.Get(ctx, c.OrgID, id)
}

func (s *Service) countAttachments(ctx context.Context, q *db.Queries, orgID, id uuid.UUID) (int64, error) {
	if _, err := q.GetLetterIn(ctx, db.GetLetterInParams{OrgID: orgID, ID: id}); err != nil {
		return 0, err
	}
	return q.CountLetterInAttachments(ctx, db.CountLetterInAttachmentsParams{OrgID: orgID, LetterInID: id})
}

// RemoveAttachment melepas lampiran dari surat dan menghapus (soft) berkasnya.
func (s *Service) RemoveAttachment(ctx context.Context, c pauth.Claims, id, fileID uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterIn(ctx, db.LockLetterInParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		n, err := q.DeleteLetterInAttachment(ctx, db.DeleteLetterInAttachmentParams{OrgID: c.OrgID, LetterInID: id, FileID: fileID})
		if err != nil {
			return err
		}
		if n == 0 {
			return httpx.NotFound("Lampiran tidak ditemukan")
		}
		if _, err := q.SoftDeleteFile(ctx, db.SoftDeleteFileParams{OrgID: c.OrgID, ID: fileID}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "letter_in", EntityID: id,
			Summary: "Menghapus lampiran surat " + l.AgendaNo, Changes: map[string]any{"attachment_removed": fileID}})
	})
}

// ---- disposisi

// ListByLetter daftar disposisi suatu surat.
func (s *Service) ListByLetter(ctx context.Context, orgID, letterID uuid.UUID, p api.ListDispositionsParams, page, limit int) ([]db.ListDispositionsRow, int64, error) {
	if _, err := s.d.Q.GetLetterIn(ctx, db.GetLetterInParams{OrgID: orgID, ID: letterID}); err != nil {
		return nil, 0, err
	}
	return s.listDispositions(ctx, orgID, &letterID, nil, nil, p.Q, p.Sort, page, limit)
}

// ListMine daftar disposisi untuk user.
func (s *Service) ListMine(ctx context.Context, c pauth.Claims, p api.ListMyDispositionsParams, page, limit int) ([]db.ListDispositionsRow, int64, error) {
	var status *string
	if p.Status != nil {
		v := string(*p.Status)
		status = &v
	}
	return s.listDispositions(ctx, c.OrgID, nil, &c.UserID, status, p.Q, p.Sort, page, limit)
}

func (s *Service) listDispositions(ctx context.Context, orgID uuid.UUID, letterID, toUser *uuid.UUID, status, q, sortP *string, page, limit int) ([]db.ListDispositionsRow, int64, error) {
	sort, err := checkSort(sortP, dispositionSort, "created_at, -created_at, due_date, atau -due_date")
	if err != nil {
		return nil, 0, err
	}
	qq := likeArg(q)
	total, err := s.d.Q.CountDispositions(ctx, db.CountDispositionsParams{OrgID: orgID, LetterInID: letterID, ToUserID: toUser, Status: status, Q: qq})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListDispositions(ctx, db.ListDispositionsParams{OrgID: orgID, LetterInID: letterID, ToUserID: toUser, Status: status,
		Q: qq, Sort: sort, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	return rows, total, err
}

func (s *Service) getDisposition(ctx context.Context, orgID, id uuid.UUID) (db.ListDispositionsRow, error) {
	rows, err := s.d.Q.ListDispositions(ctx, db.ListDispositionsParams{OrgID: orgID, ID: &id, RowLimit: 1})
	if err != nil {
		return db.ListDispositionsRow{}, err
	}
	if len(rows) == 0 {
		return db.ListDispositionsRow{}, httpx.NotFound("Disposisi tidak ditemukan")
	}
	return rows[0], nil
}

func truncate(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n]) + "..."
	}
	return s
}

// CreateDisposition membuat disposisi, menandai surat didisposisi, dan memberi notifikasi penerima.
func (s *Service) CreateDisposition(ctx context.Context, c pauth.Claims, letterID uuid.UUID, req api.CreateDispositionRequest) (db.ListDispositionsRow, error) {
	var id uuid.UUID
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		l, err := q.LockLetterIn(ctx, db.LockLetterInParams{OrgID: c.OrgID, ID: letterID})
		if err != nil {
			return err
		}
		if l.Status == "arsip" {
			return httpx.InvalidState("Surat yang sudah diarsipkan tidak dapat didisposisikan")
		}
		if _, err := q.ActiveUserName(ctx, db.ActiveUserNameParams{OrgID: c.OrgID, ID: req.ToUserId}); err != nil {
			if err == pgx.ErrNoRows {
				return httpx.Validation("Penerima tidak ditemukan", httpx.FieldError{Field: "to_user_id", Message: "Penerima harus pengguna aktif di organisasi ini"})
			}
			return err
		}
		var due *time.Time
		if req.DueDate != nil {
			due = &req.DueDate.Time
		}
		d, err := q.InsertDisposition(ctx, db.InsertDispositionParams{OrgID: c.OrgID, LetterInID: letterID, FromUserID: c.UserID,
			ToUserID: req.ToUserId, Instruction: strings.TrimSpace(req.Instruction), Priority: string(req.Priority), DueDate: pgDatePtr(due)})
		if err != nil {
			return err
		}
		id = d.ID
		if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "disposition", EntityID: d.ID,
			Summary: "Membuat disposisi surat " + l.AgendaNo, Changes: map[string]any{"letter_in_id": letterID, "to_user_id": d.ToUserID, "priority": d.Priority}}); err != nil {
			return err
		}
		if l.Status != "didisposisi" {
			if _, err := q.SetLetterInStatus(ctx, db.SetLetterInStatusParams{OrgID: c.OrgID, ID: letterID, Status: "didisposisi"}); err != nil {
				return err
			}
			if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "letter_in", EntityID: letterID,
				Summary: "Status surat otomatis didisposisi", Changes: map[string]any{"status": map[string]any{"from": l.Status, "to": "didisposisi"}}}); err != nil {
				return err
			}
		}
		from, _ := q.ActiveUserName(ctx, db.ActiveUserNameParams{OrgID: c.OrgID, ID: c.UserID})
		return notify.Create(ctx, tx, notify.Notification{OrgID: c.OrgID, UserID: d.ToUserID, Type: "disposition", Title: "Disposisi baru",
			Body: truncate(fmt.Sprintf("%s: %s - %s", from, l.Subject, d.Instruction), 200), Link: "/surat/masuk/" + letterID.String()})
	})
	if err != nil {
		return db.ListDispositionsRow{}, err
	}
	return s.getDisposition(ctx, c.OrgID, id)
}

// UpdateDispositionStatus: penerima maju satu langkah (pending>dibaca>selesai) dan boleh menulis catatan;
// pemegang letters_in:dispose boleh mengubah ke status apa pun.
func (s *Service) UpdateDispositionStatus(ctx context.Context, c pauth.Claims, id uuid.UUID, req api.UpdateDispositionStatusRequest) (db.ListDispositionsRow, error) {
	to := string(req.Status)
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		d, err := q.LockDisposition(ctx, db.LockDispositionParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		canDispose := rbac.Can(c.Role, "letters_in:dispose")
		if d.ToUserID != c.UserID && !canDispose {
			return httpx.Forbidden("Anda bukan penerima disposisi ini")
		}
		if !canDispose && to != d.Status && slices.Index(dispositionStatusOrder, to) != slices.Index(dispositionStatusOrder, d.Status)+1 {
			return httpx.InvalidState(fmt.Sprintf("Status disposisi tidak dapat diubah dari %q ke %q", d.Status, to))
		}
		var completed *time.Time
		if to == "selesai" {
			completed = d.CompletedAt
			if d.Status != "selesai" || completed == nil {
				now := time.Now()
				completed = &now
			}
		}
		var note *string
		if req.Note != nil {
			v := strings.TrimSpace(*req.Note)
			note = &v
		}
		u, err := q.UpdateDisposition(ctx, db.UpdateDispositionParams{OrgID: c.OrgID, ID: id, Status: to, CompletedAt: completed, Note: note})
		if err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "disposition", EntityID: id,
			Summary: "Mengubah disposisi", Changes: audit.Diff(d, u)}); err != nil {
			return err
		}
		if to != "selesai" || d.Status == "selesai" {
			return nil
		}
		l, err := q.LockLetterIn(ctx, db.LockLetterInParams{OrgID: c.OrgID, ID: d.LetterInID})
		if err != nil {
			return err
		}
		left, err := q.CountUnfinishedDispositions(ctx, db.CountUnfinishedDispositionsParams{OrgID: c.OrgID, LetterInID: d.LetterInID})
		if err != nil {
			return err
		}
		if left == 0 && l.Status != "selesai" && l.Status != "arsip" {
			if _, err := q.SetLetterInStatus(ctx, db.SetLetterInStatusParams{OrgID: c.OrgID, ID: l.ID, Status: "selesai"}); err != nil {
				return err
			}
			if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "letter_in", EntityID: l.ID,
				Summary: "Status surat otomatis selesai", Changes: map[string]any{"status": map[string]any{"from": l.Status, "to": "selesai"}}}); err != nil {
				return err
			}
		}
		who, _ := q.ActiveUserName(ctx, db.ActiveUserNameParams{OrgID: c.OrgID, ID: d.ToUserID})
		return notify.Create(ctx, tx, notify.Notification{OrgID: c.OrgID, UserID: d.FromUserID, Type: "disposition", Title: "Disposisi selesai",
			Body: truncate(fmt.Sprintf("%s menyelesaikan disposisi surat %s", who, l.AgendaNo), 200), Link: "/surat/masuk/" + l.ID.String()})
	})
	if err != nil {
		return db.ListDispositionsRow{}, err
	}
	return s.getDisposition(ctx, c.OrgID, id)
}
