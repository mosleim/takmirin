package documents

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"image"
	"image/png"
	"io"
	"net/http"
	"net/netip"
	"path/filepath"
	"strings"
	"time"

	"github.com/disintegration/imaging"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/config"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/files"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/notify"
	"github.com/takmirin/api/internal/platform/pdf"
	"github.com/takmirin/api/internal/platform/rbac"
	"github.com/takmirin/api/internal/platform/tenant"
)

const (
	maxDocBytes       = 20 << 20
	maxSignatureBytes = 300 << 10
	signatureWidth    = 600
	maxSignatureSide  = 4096
	maxSigners        = 6
	mimePDF           = "application/pdf"
	mimeDOCX          = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	mimeXLSX          = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)

type sigRow = db.ListSignaturesByDocumentsRow

type service struct {
	d     *app.Deps
	files *files.Service
}

func newService(d *app.Deps) *service { return &service{d: d, files: files.NewService(d)} }

var _ Service = (*service)(nil)

// codeDocumentLocked kode error khusus dokumen terkunci (00-OVERVIEW §5).
const codeDocumentLocked = "DOCUMENT_LOCKED"

func lockedErr(detail string) *httpx.AppError {
	return httpx.NewAppError(http.StatusConflict, codeDocumentLocked, "Document locked", detail)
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

func signerRoles() []string {
	var out []string
	for _, r := range rbac.Roles {
		if rbac.Can(r, "documents:sign") {
			out = append(out, r)
		}
	}
	return out
}

func checkSort(sort string, allowed ...string) error {
	if sort == "" {
		return nil
	}
	for _, a := range allowed {
		if sort == a {
			return nil
		}
	}
	return httpx.Validation("Kolom sort tidak didukung", httpx.FieldError{Field: "sort", Message: "Gunakan: " + strings.Join(allowed, ", ")})
}

func sha256Hex(b []byte) string {
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

// blob membaca isi berkas (files.id) dari storage; kunci diambil dari baris files milik org.
func (s *service) blob(ctx context.Context, q *db.Queries, orgID, fileID uuid.UUID) (db.File, []byte, error) {
	f, err := q.GetFile(ctx, db.GetFileParams{OrgID: orgID, ID: fileID})
	if err != nil {
		return db.File{}, nil, err
	}
	rc, err := s.d.Storage.Open(ctx, f.StorageKey)
	if err != nil {
		return f, nil, err
	}
	defer rc.Close()
	b, err := io.ReadAll(rc)
	return f, b, err
}

// ---- unggah & baca ----

func detectDocMime(data []byte) (string, bool) {
	head := data
	if len(head) > 512 {
		head = head[:512]
	}
	switch ct := http.DetectContentType(head); ct {
	case mimePDF, "image/png", "image/jpeg":
		return ct, true
	case "application/zip":
		zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			return ct, false
		}
		for _, f := range zr.File {
			switch {
			case strings.HasPrefix(f.Name, "word/"):
				return mimeDOCX, true
			case strings.HasPrefix(f.Name, "xl/"):
				return mimeXLSX, true
			}
		}
		return ct, false
	default:
		return ct, false
	}
}

func sanitizeName(n string) string {
	n = filepath.Base(strings.ReplaceAll(n, `\`, "/"))
	n = strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`"<>:|?*/\`, r) {
			return -1
		}
		return r
	}, n)
	if n = strings.Trim(n, " ."); n == "" {
		return "berkas"
	}
	if r := []rune(n); len(r) > 150 {
		n = string(r[:150])
	}
	return n
}

func (s *service) Create(ctx context.Context, c pauth.Claims, title, category, filename string, data []byte) (Document, error) {
	if len(data) > maxDocBytes {
		return Document{}, httpx.FileTooLarge("Ukuran berkas maksimal 20 MB")
	}
	if len(data) == 0 {
		return Document{}, httpx.Validation("Berkas kosong", httpx.FieldError{Field: "file", Message: "Berkas kosong"})
	}
	mime, ok := detectDocMime(data)
	if !ok {
		return Document{}, httpx.UnsupportedMedia("Tipe berkas tidak didukung: " + mime)
	}
	var doc Document
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		f, err := s.files.Save(ctx, tx, q, files.SaveInput{OrgID: c.OrgID, CreatedBy: &c.UserID, Purpose: "document",
			Name: sanitizeName(filename), Mime: mime, Data: data})
		if err != nil {
			return err
		}
		doc, err = q.InsertDocument(ctx, db.InsertDocumentParams{OrgID: c.OrgID, Title: strings.TrimSpace(title), Category: category,
			Kind: "upload", FileID: f.ID, FileSha256: f.Sha256, Status: "draft", CreatedBy: &c.UserID})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "document", EntityID: doc.ID,
			Summary: "Mengunggah dokumen " + doc.Title, Changes: map[string]any{"category": doc.Category, "file_sha256": doc.FileSha256}})
	})
	return doc, err
}

func (s *service) signaturesFor(ctx context.Context, q *db.Queries, orgID uuid.UUID, ids ...uuid.UUID) (map[uuid.UUID][]sigRow, error) {
	rows, err := q.ListSignaturesByDocuments(ctx, db.ListSignaturesByDocumentsParams{OrgID: orgID, DocumentIds: ids})
	if err != nil {
		return nil, err
	}
	out := map[uuid.UUID][]sigRow{}
	for _, r := range rows {
		out[r.DocumentID] = append(out[r.DocumentID], r)
	}
	return out, nil
}

// Get mengambil dokumen + penandatangan.
func (s *service) Get(ctx context.Context, orgID, id uuid.UUID) (Document, []sigRow, error) {
	doc, err := s.d.Q.GetDocument(ctx, db.GetDocumentParams{OrgID: orgID, ID: id})
	if err != nil {
		return Document{}, nil, err
	}
	m, err := s.signaturesFor(ctx, s.d.Q, orgID, id)
	return doc, m[id], err
}

// List daftar dokumen + penandatangan tiap dokumen.
func (s *service) List(ctx context.Context, c pauth.Claims, scope string, status, category, q *string, sort string, page, limit int) ([]Document, map[uuid.UUID][]sigRow, int64, error) {
	if err := checkSort(sort, "created_at", "-created_at", "title", "-title", "completed_at", "-completed_at"); err != nil {
		return nil, nil, 0, err
	}
	cnt, err := s.d.Q.CountDocuments(ctx, db.CountDocumentsParams{OrgID: c.OrgID, Status: status, Category: category, Q: likeArg(q), Scope: scope, UserID: c.UserID})
	if err != nil {
		return nil, nil, 0, err
	}
	rows, err := s.d.Q.ListDocuments(ctx, db.ListDocumentsParams{OrgID: c.OrgID, Status: status, Category: category, Q: likeArg(q), Scope: scope,
		UserID: c.UserID, Sort: sort, RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, nil, 0, err
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	sigs, err := s.signaturesFor(ctx, s.d.Q, c.OrgID, ids...)
	return rows, sigs, cnt, err
}

// Delete menghapus (soft) dokumen draft yang belum terkunci.
func (s *service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		doc, err := q.GetDocumentForUpdate(ctx, db.GetDocumentForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if doc.LockedAt != nil {
			return lockedErr("Dokumen terkunci dan tidak dapat dihapus")
		}
		if doc.Status != "draft" {
			return httpx.InvalidState("Hanya dokumen draft yang dapat dihapus")
		}
		if _, err := q.SoftDeleteDocument(ctx, db.SoftDeleteDocumentParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "document", EntityID: id, Summary: "Menghapus dokumen " + doc.Title})
	})
}

// validateSigners memastikan 1..6 penandatangan unik, aktif, ber-documents:sign di org.
func validateSigners(ctx context.Context, q *db.Queries, orgID uuid.UUID, ids []uuid.UUID) error {
	field := func(msg string) error {
		return httpx.Validation(msg, httpx.FieldError{Field: "signer_user_ids", Message: msg})
	}
	if len(ids) < 1 || len(ids) > maxSigners {
		return field("Jumlah penandatangan harus 1 sampai 6")
	}
	seen := map[uuid.UUID]bool{}
	for _, id := range ids {
		if seen[id] {
			return field("Penandatangan tidak boleh duplikat")
		}
		seen[id] = true
	}
	ok, err := q.ListActiveSignerUsers(ctx, db.ListActiveSignerUsersParams{OrgID: orgID, Roles: signerRoles(), Ids: ids})
	if err != nil {
		return err
	}
	if len(ok) != len(ids) {
		return field("Semua penandatangan harus pengguna aktif dengan izin menandatangani")
	}
	return nil
}

func replaceSigners(ctx context.Context, q *db.Queries, orgID, docID uuid.UUID, ids []uuid.UUID) error {
	if err := q.DeleteDocumentSignatures(ctx, db.DeleteDocumentSignaturesParams{OrgID: orgID, DocumentID: docID}); err != nil {
		return err
	}
	for i, id := range ids {
		if _, err := q.InsertDocumentSignature(ctx, db.InsertDocumentSignatureParams{OrgID: orgID, DocumentID: docID, SignerUserID: id, StepOrder: int32(i + 1)}); err != nil {
			return err
		}
	}
	return nil
}

func (s *service) SetSigners(ctx context.Context, c pauth.Claims, id uuid.UUID, ids []uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		doc, err := q.GetDocumentForUpdate(ctx, db.GetDocumentForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if doc.LockedAt != nil {
			return lockedErr("Dokumen terkunci: penandatangan tidak dapat diubah")
		}
		if err := validateSigners(ctx, q, c.OrgID, ids); err != nil {
			return err
		}
		if err := replaceSigners(ctx, q, c.OrgID, id, ids); err != nil {
			return err
		}
		strs := make([]string, len(ids))
		for i, u := range ids {
			strs[i] = u.String()
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "document", EntityID: id,
			Summary: "Mengatur penandatangan dokumen " + doc.Title, Changes: map[string]any{"signer_user_ids": strs}})
	})
}

func notifyUser(ctx context.Context, tx pgx.Tx, orgID, userID uuid.UUID, typ, title, body string, docID uuid.UUID) error {
	return notify.Create(ctx, tx, notify.Notification{OrgID: orgID, UserID: userID, Type: typ, Title: title, Body: body, Link: "/dokumen/" + docID.String()})
}

func (s *service) StartSigning(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		doc, err := q.GetDocumentForUpdate(ctx, db.GetDocumentForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if doc.LockedAt != nil || doc.Status != "draft" {
			return lockedErr("Proses tanda tangan sudah dimulai")
		}
		f, err := q.GetFile(ctx, db.GetFileParams{OrgID: c.OrgID, ID: doc.FileID})
		if err != nil {
			return err
		}
		if f.MimeType != mimePDF {
			return httpx.InvalidState("Hanya dokumen PDF yang dapat ditandatangani")
		}
		sigs, err := s.signaturesFor(ctx, q, c.OrgID, id)
		if err != nil {
			return err
		}
		if len(sigs[id]) == 0 {
			return httpx.InvalidState("Atur minimal satu penandatangan terlebih dahulu")
		}
		if _, err := q.LockDocumentForSigning(ctx, db.LockDocumentForSigningParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "document", EntityID: id,
			Summary: "Memulai proses tanda tangan " + doc.Title, Changes: map[string]any{"status": map[string]any{"from": "draft", "to": "signing"}}}); err != nil {
			return err
		}
		return notifyUser(ctx, tx, c.OrgID, sigs[id][0].SignerUserID, "document_sign_request", "Dokumen menunggu tanda tangan Anda", doc.Title, id)
	})
}

// ---- tanda tangan ----

// turn mengembalikan baris milik user dan baris yang sedang mendapat giliran (pending dengan step_order terkecil).
func turn(sigs []sigRow, userID uuid.UUID) (mine, current *sigRow) {
	for i := range sigs {
		if sigs[i].Status == "pending" && current == nil {
			current = &sigs[i]
		}
		if sigs[i].SignerUserID == userID {
			mine = &sigs[i]
		}
	}
	return mine, current
}

func (s *service) checkTurn(sigs []sigRow, userID uuid.UUID) (*sigRow, error) {
	mine, current := turn(sigs, userID)
	switch {
	case mine == nil:
		return nil, httpx.Forbidden("Anda bukan penandatangan dokumen ini")
	case mine.Status != "pending":
		return nil, httpx.InvalidState("Anda sudah memproses dokumen ini")
	case current == nil || current.ID != mine.ID:
		return nil, httpx.InvalidState("Belum giliran Anda menandatangani")
	}
	return mine, nil
}

var errTampered = errors.New("documents: hash berkas asli berubah")

func (s *service) Sign(ctx context.Context, c pauth.Claims, id uuid.UUID, ip *netip.Addr, ua string) (Document, []sigRow, error) {
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		doc, err := q.GetDocumentForUpdate(ctx, db.GetDocumentForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if doc.Status != "signing" {
			return httpx.InvalidState("Dokumen tidak sedang dalam proses tanda tangan")
		}
		m, err := s.signaturesFor(ctx, q, c.OrgID, id)
		if err != nil {
			return err
		}
		mine, err := s.checkTurn(m[id], c.UserID)
		if err != nil {
			return err
		}
		u, err := q.GetUser(ctx, db.GetUserParams{OrgID: c.OrgID, ID: c.UserID})
		if err != nil {
			return err
		}
		if u.SignatureFileID == nil {
			return httpx.InvalidState("Unggah gambar tanda tangan Anda terlebih dahulu (PUT /users/me/signature)")
		}
		_, orig, err := s.blob(ctx, q, c.OrgID, doc.FileID)
		if err != nil {
			return err
		}
		sum := sha256Hex(orig)
		if sum != doc.FileSha256 {
			return errTampered
		}
		if _, err := q.MarkSignatureSigned(ctx, db.MarkSignatureSignedParams{OrgID: c.OrgID, ID: mine.ID, DocSha256: &sum,
			SignatureFileID: u.SignatureFileID, Ip: ip, UserAgent: &ua}); err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Sign, EntityType: "document", EntityID: id,
			Summary: "Menandatangani dokumen " + doc.Title, Changes: map[string]any{"step_order": mine.StepOrder, "doc_sha256": sum}}); err != nil {
			return err
		}
		var next *sigRow
		for i := range m[id] {
			if m[id][i].Status == "pending" && m[id][i].ID != mine.ID {
				next = &m[id][i]
				break
			}
		}
		if next != nil {
			return notifyUser(ctx, tx, c.OrgID, next.SignerUserID, "document_sign_request", "Dokumen menunggu tanda tangan Anda", doc.Title, id)
		}
		_, err = s.finalize(ctx, tx, q, c, doc, orig)
		return err
	})
	if errors.Is(err, errTampered) {
		// transaksi sudah rollback; catat percobaan pada transaksi terpisah agar jejaknya tetap ada.
		_ = s.d.Tx(ctx, func(tx pgx.Tx, _ *db.Queries) error {
			return audit.Record(ctx, tx, audit.Entry{Action: audit.Other, EntityType: "document", EntityID: id,
				Summary: "Penandatanganan ditolak: hash berkas asli tidak cocok"})
		})
		return Document{}, nil, lockedErr("Berkas asli dokumen berubah sejak dikunci; penandatanganan dibatalkan")
	}
	if err != nil {
		return Document{}, nil, err
	}
	return s.Get(ctx, c.OrgID, id)
}

// verifyURL adalah tautan verifikasi dokumen di alamat organisasi.
func verifyURL(cfg config.Config, slug, code string) string {
	return tenant.PublicURL(cfg, slug) + "/verifikasi/" + code
}

// finalize membuat Lembar Pengesahan, menggabungkannya dengan berkas asli, dan menyelesaikan dokumen (dalam tx pemanggil).
func (s *service) finalize(ctx context.Context, tx pgx.Tx, q *db.Queries, c pauth.Claims, doc Document, orig []byte) (Document, error) {
	org, err := q.GetOrgForSheet(ctx, c.OrgID)
	if err != nil {
		return Document{}, err
	}
	loc := loadZone(org.Timezone)
	m, err := s.signaturesFor(ctx, q, c.OrgID, doc.ID)
	if err != nil {
		return Document{}, err
	}
	data := sheetData{Title: doc.Title, VerifyCode: doc.VerifyCode, SHA256: doc.FileSha256,
		VerifyURL: verifyURL(s.d.Cfg, org.Slug, doc.VerifyCode)}
	for _, sg := range m[doc.ID] {
		ss := sheetSigner{Order: int(sg.StepOrder), Name: sg.SignerName, Role: sg.SignerRole}
		if sg.SignedAt != nil {
			ss.SignedAt = *sg.SignedAt
		}
		if sg.SignatureFileID != nil {
			if _, img, err := s.blob(ctx, q, c.OrgID, *sg.SignatureFileID); err == nil {
				ss.Image = img
			}
		}
		data.Signers = append(data.Signers, ss)
	}
	if data.QR, err = pdf.QRPNG(data.VerifyURL, 240); err != nil {
		return Document{}, err
	}
	page := pdf.LetterLayout(pdf.OrgInfo{Name: org.Name, Address: org.Address}, nil, nil, sheetBody(data, loc))
	sheet, err := s.d.PDF.HTMLToPDF(ctx, page, pdf.Options{PageSize: "A4"})
	if err != nil {
		return Document{}, err
	}
	merged, err := pdf.Merge(ctx, bytes.NewReader(orig), bytes.NewReader(sheet))
	if err != nil {
		return Document{}, err
	}
	base := strings.TrimSuffix(sanitizeName(doc.Title), filepath.Ext(doc.Title))
	f, err := s.files.Save(ctx, tx, q, files.SaveInput{OrgID: c.OrgID, CreatedBy: &c.UserID, Purpose: "document_signed",
		Name: base + "-signed.pdf", Mime: mimePDF, Data: merged})
	if err != nil {
		return Document{}, err
	}
	done, err := q.CompleteDocument(ctx, db.CompleteDocumentParams{OrgID: c.OrgID, ID: doc.ID, SignedFileID: &f.ID, SignedSha256: &f.Sha256})
	if err != nil {
		return Document{}, err
	}
	if err := runHooks(ctx, tx, &completion, done); err != nil {
		return Document{}, err
	}
	if done.CreatedBy != nil {
		if err := notifyUser(ctx, tx, c.OrgID, *done.CreatedBy, "document_signed", "Dokumen selesai ditandatangani", done.Title, done.ID); err != nil {
			return Document{}, err
		}
	}
	return done, audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "document", EntityID: done.ID,
		Summary: "Dokumen selesai ditandatangani " + done.Title, Changes: map[string]any{"status": map[string]any{"from": "signing", "to": "signed"}, "signed_sha256": f.Sha256}})
}

func (s *service) Decline(ctx context.Context, c pauth.Claims, id uuid.UUID, reason string, ip *netip.Addr, ua string) (Document, []sigRow, error) {
	err := s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		doc, err := q.GetDocumentForUpdate(ctx, db.GetDocumentForUpdateParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		if doc.Status != "signing" {
			return httpx.InvalidState("Dokumen tidak sedang dalam proses tanda tangan")
		}
		m, err := s.signaturesFor(ctx, q, c.OrgID, id)
		if err != nil {
			return err
		}
		mine, err := s.checkTurn(m[id], c.UserID)
		if err != nil {
			return err
		}
		if _, err := q.MarkSignatureDeclined(ctx, db.MarkSignatureDeclinedParams{OrgID: c.OrgID, ID: mine.ID, Reason: &reason, Ip: ip, UserAgent: &ua}); err != nil {
			return err
		}
		done, err := q.DeclineDocument(ctx, db.DeclineDocumentParams{OrgID: c.OrgID, ID: id, Reason: &reason})
		if err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Decline, EntityType: "document", EntityID: id,
			Summary: "Menolak menandatangani dokumen " + doc.Title, Changes: map[string]any{"reason": reason, "step_order": mine.StepOrder}}); err != nil {
			return err
		}
		if err := runHooks(ctx, tx, &declined, done); err != nil {
			return err
		}
		if done.CreatedBy != nil {
			return notifyUser(ctx, tx, c.OrgID, *done.CreatedBy, "document_declined", "Dokumen ditolak penandatangan", done.Title, id)
		}
		return nil
	})
	if err != nil {
		return Document{}, nil, err
	}
	return s.Get(ctx, c.OrgID, id)
}

// ---- API Go untuk modul lain ----

func (s *service) CreateForLetterOut(ctx context.Context, tx pgx.Tx, in CreateForLetterOutInput) (Document, error) {
	q := s.d.Q.WithTx(tx)
	if err := validateSigners(ctx, q, in.OrgID, in.SignerIDs); err != nil {
		return Document{}, err
	}
	f, err := q.GetFile(ctx, db.GetFileParams{OrgID: in.OrgID, ID: in.FileID})
	if err != nil {
		return Document{}, err
	}
	if f.MimeType != mimePDF {
		return Document{}, httpx.InvalidState("Hanya dokumen PDF yang dapat ditandatangani")
	}
	now := time.Now()
	doc, err := q.InsertDocument(ctx, db.InsertDocumentParams{OrgID: in.OrgID, Title: in.Title, Category: "umum", Kind: "letter_out",
		SourceLetterOutID: &in.LetterOutID, FileID: f.ID, FileSha256: f.Sha256, Status: "signing", LockedAt: &now, CreatedBy: &in.CreatedBy})
	if err != nil {
		return Document{}, err
	}
	if err := replaceSigners(ctx, q, in.OrgID, doc.ID, in.SignerIDs); err != nil {
		return Document{}, err
	}
	if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "document", EntityID: doc.ID, OrgID: in.OrgID, ActorID: in.CreatedBy,
		Summary: "Membuat dokumen dari surat keluar " + doc.Title, Changes: map[string]any{"kind": "letter_out", "letter_out_id": in.LetterOutID.String()}}); err != nil {
		return Document{}, err
	}
	return doc, notifyUser(ctx, tx, in.OrgID, in.SignerIDs[0], "document_sign_request", "Dokumen menunggu tanda tangan Anda", doc.Title, doc.ID)
}

func (s *service) Cancel(ctx context.Context, tx pgx.Tx, docID uuid.UUID, reason string) error {
	c, ok := pauth.FromContext(ctx)
	if !ok {
		return errors.New("documents: Cancel butuh claims pada context")
	}
	q := s.d.Q.WithTx(tx)
	doc, err := q.GetDocumentForUpdate(ctx, db.GetDocumentForUpdateParams{OrgID: c.OrgID, ID: docID})
	if err != nil {
		return err
	}
	if doc.Status != "signing" {
		return httpx.InvalidState("Dokumen tidak sedang dalam proses tanda tangan")
	}
	if _, err := q.DeclineDocument(ctx, db.DeclineDocumentParams{OrgID: c.OrgID, ID: docID, Reason: &reason}); err != nil {
		return err
	}
	return audit.Record(ctx, tx, audit.Entry{Action: audit.Void, EntityType: "document", EntityID: docID,
		Summary: "Membatalkan dokumen " + doc.Title, Changes: map[string]any{"reason": reason}})
}

// ---- unduh, kandidat, tanda tangan saya ----

// OpenFile membuka berkas asli (signed=false) atau berkas bertanda tangan (signed=true) milik dokumen.
func (s *service) OpenFile(ctx context.Context, orgID, id uuid.UUID, signed bool) (db.File, io.ReadCloser, error) {
	doc, err := s.d.Q.GetDocument(ctx, db.GetDocumentParams{OrgID: orgID, ID: id})
	if err != nil {
		return db.File{}, nil, err
	}
	fid := doc.FileID
	if signed {
		if doc.SignedFileID == nil {
			return db.File{}, nil, httpx.NotFound("Dokumen belum selesai ditandatangani")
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

func (s *service) SignaturesPage(ctx context.Context, orgID, id uuid.UUID, q *string, sort string, page, limit int) ([]sigRow, int64, error) {
	if err := checkSort(sort, "step_order", "-step_order"); err != nil {
		return nil, 0, err
	}
	if _, err := s.d.Q.GetDocument(ctx, db.GetDocumentParams{OrgID: orgID, ID: id}); err != nil {
		return nil, 0, err
	}
	total, err := s.d.Q.CountSignatures(ctx, db.CountSignaturesParams{OrgID: orgID, DocumentID: id, Q: likeArg(q)})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListSignaturesPage(ctx, db.ListSignaturesPageParams{OrgID: orgID, DocumentID: id, Q: likeArg(q), Sort: sort,
		RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	out := make([]sigRow, len(rows))
	for i, r := range rows {
		out[i] = sigRow(r)
	}
	return out, total, err
}

func (s *service) Candidates(ctx context.Context, orgID uuid.UUID, q *string, sort string, page, limit int) ([]db.ListSignerCandidatesRow, int64, error) {
	if err := checkSort(sort, "full_name", "-full_name"); err != nil {
		return nil, 0, err
	}
	total, err := s.d.Q.CountSignerCandidates(ctx, db.CountSignerCandidatesParams{OrgID: orgID, Roles: signerRoles(), Q: likeArg(q)})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListSignerCandidates(ctx, db.ListSignerCandidatesParams{OrgID: orgID, Roles: signerRoles(), Q: likeArg(q), Sort: sort,
		RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	return rows, total, err
}

// UploadMySignature memvalidasi PNG (≤300 KB), memperkecil lebar maks 600 px, dan menautkannya ke user.
func (s *service) UploadMySignature(ctx context.Context, c pauth.Claims, filename string, data []byte) (db.File, error) {
	if len(data) > maxSignatureBytes {
		return db.File{}, httpx.FileTooLarge("Ukuran gambar tanda tangan maksimal 300 KB")
	}
	if len(data) == 0 {
		return db.File{}, httpx.Validation("Berkas kosong", httpx.FieldError{Field: "file", Message: "Berkas kosong"})
	}
	if ct := http.DetectContentType(data); ct != "image/png" {
		return db.File{}, httpx.UnsupportedMedia("Tanda tangan harus PNG (terdeteksi " + ct + ")")
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return db.File{}, httpx.UnsupportedMedia("Gambar tidak dapat dibaca")
	}
	if cfg.Width > maxSignatureSide || cfg.Height > maxSignatureSide {
		return db.File{}, httpx.Validation("Dimensi gambar terlalu besar", httpx.FieldError{Field: "file", Message: "Maksimal 4096x4096 piksel"})
	}
	img, err := imaging.Decode(bytes.NewReader(data))
	if err != nil {
		return db.File{}, httpx.UnsupportedMedia("Gambar tidak dapat dibaca")
	}
	if img.Bounds().Dx() > signatureWidth {
		img = imaging.Resize(img, signatureWidth, 0, imaging.Lanczos)
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return db.File{}, err
	}
	var f db.File
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		var err error
		if f, err = s.files.Save(ctx, tx, q, files.SaveInput{OrgID: c.OrgID, CreatedBy: &c.UserID, Purpose: "signature",
			Name: sanitizeName(filename), Mime: "image/png", Data: buf.Bytes()}); err != nil {
			return err
		}
		if err := q.SetUserSignatureFile(ctx, db.SetUserSignatureFileParams{OrgID: c.OrgID, ID: c.UserID, FileID: &f.ID}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Update, EntityType: "user", EntityID: c.UserID, Summary: "Mengunggah tanda tangan"})
	})
	return f, err
}

// MySignature file tanda tangan user (nil bila belum ada).
func (s *service) MySignature(ctx context.Context, c pauth.Claims) (*db.File, error) {
	u, err := s.d.Q.GetUser(ctx, db.GetUserParams{OrgID: c.OrgID, ID: c.UserID})
	if err != nil {
		return nil, err
	}
	if u.SignatureFileID == nil {
		return nil, nil
	}
	f, err := s.d.Q.GetFile(ctx, db.GetFileParams{OrgID: c.OrgID, ID: *u.SignatureFileID})
	if err != nil {
		return nil, err
	}
	return &f, nil
}

// ---- verifikasi publik ----

type verifyOut struct {
	Row   db.GetDocumentByVerifyCodeRow
	Valid bool
	Sigs  []sigRow
}

func (s *service) blobSHA(ctx context.Context, key string) (string, error) {
	rc, err := s.d.Storage.Open(ctx, key)
	if err != nil {
		return "", err
	}
	defer rc.Close()
	h := sha256.New()
	if _, err := io.Copy(h, rc); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func (s *service) Verify(ctx context.Context, code string) (verifyOut, error) {
	row, err := s.d.Q.GetDocumentByVerifyCode(ctx, code)
	if err != nil {
		return verifyOut{}, err
	}
	// Host milik organisasi lain: sama seperti kode tidak dikenal. Host tanpa organisasi (domain lama) tetap dilayani.
	if o, ok := tenant.FromContext(ctx); ok && o.ID != row.OrgID {
		return verifyOut{}, pgx.ErrNoRows
	}
	out := verifyOut{Row: row}
	if row.Status != "signed" || row.SignedFileID == nil || row.SignedSha256 == nil {
		return out, nil
	}
	m, err := s.signaturesFor(ctx, s.d.Q, row.OrgID, row.ID)
	if err != nil {
		return out, err
	}
	out.Sigs = m[row.ID]
	check := func(fileID uuid.UUID, want string) bool {
		f, err := s.d.Q.GetFile(ctx, db.GetFileParams{OrgID: row.OrgID, ID: fileID})
		if err != nil {
			return false
		}
		got, err := s.blobSHA(ctx, f.StorageKey)
		return err == nil && got == want
	}
	out.Valid = check(*row.SignedFileID, *row.SignedSha256) && check(row.FileID, row.FileSha256)
	return out, nil
}
