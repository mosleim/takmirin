package members

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"net/mail"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/files"
	"github.com/takmirin/api/internal/modules/members/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

const (
	importPurpose    = "import_csv"
	maxImportBytes   = 5 << 20
	maxImportRows    = 5000
	maxPreviewRows   = 200
	maxReportedError = 200
)

var phoneRe = regexp.MustCompile(`^[0-9+][0-9 -]{5,19}$`)

var importColumns = []string{"nama_lengkap", "no_anggota", "jenis_kelamin", "tanggal_lahir", "telepon", "email", "alamat", "tanggal_bergabung", "status"}

// importRow satu baris CSV yang sudah diparse + divalidasi.
type importRow struct {
	Line   int
	Member db.CreateMemberParams
	Errors []string
	Dup    bool
}

func importTemplate() []byte {
	var buf bytes.Buffer
	buf.WriteString("\xef\xbb\xbf")
	w := csv.NewWriter(&buf)
	_ = w.Write(importColumns)
	_ = w.Write([]string{"Ahmad Fauzi", "A-001", "L", "1985-03-21", "081234567890", "ahmad@example.com", "Jl. Melati No. 5", "2020-01-15", "aktif"})
	_ = w.Write([]string{"Siti Aminah", "A-002", "P", "17/08/1990", "081298765432", "siti@example.com", "Jl. Mawar No. 2", "15/01/2021", "aktif"})
	w.Flush()
	return buf.Bytes()
}

func parseDate(s string) (pgtype.Date, bool) {
	for _, layout := range []string{"2006-01-02", "02/01/2006"} {
		if t, err := time.Parse(layout, s); err == nil {
			return pgtype.Date{Time: t, Valid: true}, true
		}
	}
	return pgtype.Date{}, false
}

func fileError(detail string) *httpx.AppError {
	return httpx.Validation(detail, httpx.FieldError{Field: "file", Message: detail})
}

// parseImport mem-parse CSV (BOM UTF-8, delimiter , atau ;) dan memvalidasi tiap baris. Kesalahan tingkat berkas -> 422.
func parseImport(data []byte) ([]importRow, error) {
	data = bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))
	if !utf8.Valid(data) {
		return nil, fileError("Berkas harus berenkode UTF-8")
	}
	firstLine := data
	if i := bytes.IndexByte(data, '\n'); i >= 0 {
		firstLine = data[:i]
	}
	comma := ','
	if bytes.Count(firstLine, []byte(";")) > bytes.Count(firstLine, []byte(",")) {
		comma = ';'
	}
	r := csv.NewReader(bytes.NewReader(data))
	r.Comma = comma
	r.FieldsPerRecord = -1
	r.LazyQuotes = true
	r.TrimLeadingSpace = true

	header, err := r.Read()
	if err != nil {
		return nil, fileError("Berkas kosong atau header tidak terbaca")
	}
	idx := map[string]int{}
	for i, h := range header {
		idx[strings.ToLower(strings.TrimSpace(h))] = i
	}
	if _, ok := idx["nama_lengkap"]; !ok {
		return nil, fileError("Kolom nama_lengkap wajib ada pada header")
	}
	var rows []importRow
	for {
		rec, err := r.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, fileError("CSV tidak valid: " + err.Error())
		}
		get := func(col string) string {
			if i, ok := idx[col]; ok && i < len(rec) {
				return strings.TrimSpace(rec[i])
			}
			return ""
		}
		blank := true
		for _, v := range rec {
			if strings.TrimSpace(v) != "" {
				blank = false
				break
			}
		}
		if blank {
			continue
		}
		if len(rows) >= maxImportRows {
			return nil, fileError(fmt.Sprintf("Maksimal %d baris data", maxImportRows))
		}
		line, _ := r.FieldPos(0)
		rows = append(rows, validateRow(line, get))
	}
	return rows, nil
}

func validateRow(line int, get func(string) string) importRow {
	row := importRow{Line: line}
	bad := func(msg string) { row.Errors = append(row.Errors, msg) }
	m := db.CreateMemberParams{FullName: get("nama_lengkap"), Phone: get("telepon"), Email: get("email"), Address: get("alamat"), Status: "active"}
	switch {
	case m.FullName == "":
		bad("nama_lengkap wajib diisi")
	case utf8.RuneCountInString(m.FullName) > 200:
		bad("nama_lengkap maksimal 200 karakter")
	}
	if no := get("no_anggota"); no != "" {
		if utf8.RuneCountInString(no) > 50 {
			bad("no_anggota maksimal 50 karakter")
		}
		m.MemberNo = &no
	}
	if g := strings.ToUpper(get("jenis_kelamin")); g != "" {
		if g != "L" && g != "P" {
			bad("jenis_kelamin harus L atau P")
		} else {
			m.Gender = &g
		}
	}
	if v := get("tanggal_lahir"); v != "" {
		if d, ok := parseDate(v); ok {
			m.BirthDate = d
		} else {
			bad("tanggal_lahir harus YYYY-MM-DD atau DD/MM/YYYY")
		}
	}
	if v := get("tanggal_bergabung"); v != "" {
		if d, ok := parseDate(v); ok {
			m.JoinDate = d
		} else {
			bad("tanggal_bergabung harus YYYY-MM-DD atau DD/MM/YYYY")
		}
	}
	if m.Phone != "" && !phoneRe.MatchString(m.Phone) {
		bad("telepon tidak valid")
	}
	if m.Email != "" {
		if a, err := mail.ParseAddress(m.Email); err != nil || a.Address != m.Email || len(m.Email) > 254 {
			bad("email tidak valid")
		}
	}
	if utf8.RuneCountInString(m.Address) > 500 {
		bad("alamat maksimal 500 karakter")
	}
	switch strings.ToLower(get("status")) {
	case "", "aktif", "active":
	case "nonaktif", "inactive":
		m.Status = "inactive"
	default:
		bad("status harus aktif atau nonaktif")
	}
	row.Member = m
	return row
}

// markDuplicates menandai baris yang sama dengan data yang ada (atau baris sebelumnya di berkas):
// no_anggota sama, atau nama_lengkap persis + telepon (tidak kosong) sama.
func (s *Service) markDuplicates(ctx context.Context, repo repository, orgID uuid.UUID, rows []importRow) error {
	keys, err := repo.ListMemberDedupKeys(ctx, orgID)
	if err != nil {
		return err
	}
	byNo, byNamePhone := map[string]bool{}, map[string]bool{}
	for _, k := range keys {
		if k.MemberNo != nil {
			byNo[*k.MemberNo] = true
		}
		if k.Phone != "" {
			byNamePhone[k.FullName+"\x00"+k.Phone] = true
		}
	}
	for i := range rows {
		r := &rows[i]
		if len(r.Errors) > 0 {
			continue
		}
		np := r.Member.FullName + "\x00" + r.Member.Phone
		if (r.Member.MemberNo != nil && byNo[*r.Member.MemberNo]) || (r.Member.Phone != "" && byNamePhone[np]) {
			r.Dup = true
			continue
		}
		if r.Member.MemberNo != nil {
			byNo[*r.Member.MemberNo] = true
		}
		if r.Member.Phone != "" {
			byNamePhone[np] = true
		}
	}
	return nil
}

func sampleOf(r importRow) map[string]any {
	m := r.Member
	return map[string]any{"line": r.Line, "full_name": m.FullName, "member_no": m.MemberNo, "gender": m.Gender,
		"birth_date": dateString(m.BirthDate), "phone": nonEmpty(m.Phone), "email": nonEmpty(m.Email), "address": nonEmpty(m.Address),
		"join_date": dateString(m.JoinDate), "status": m.Status, "valid": len(r.Errors) == 0, "duplicate": r.Dup}
}

// PreviewImport menyimpan CSV (purpose import_csv), mem-parse, dan mengembalikan ringkasan + contoh (maks 200 baris).
// Baris duplikat ditandai pada sample (duplicate=true) dan dihitung sebagai valid; commit melewatinya.
func (s *Service) PreviewImport(ctx context.Context, c pauth.Claims, filename string, in io.Reader) (api.MemberImportPreview, error) {
	data, err := io.ReadAll(io.LimitReader(in, maxImportBytes+1))
	if err != nil {
		return api.MemberImportPreview{}, err
	}
	fsvc := files.NewService(s.d)
	f, err := fsvc.Upload(ctx, c, files.UploadInput{Purpose: importPurpose, Filename: filename, Data: bytes.NewReader(data)})
	if err != nil {
		return api.MemberImportPreview{}, err
	}
	rows, err := parseImport(data)
	if err == nil {
		err = s.markDuplicates(ctx, s.repo(), c.OrgID, rows)
	}
	if err != nil {
		_ = fsvc.Delete(ctx, c, f.ID) // jangan tinggalkan berkas yatim
		return api.MemberImportPreview{}, err
	}
	prev := api.MemberImportPreview{ImportToken: f.ID.String(), TotalRows: len(rows), Errors: []api.MemberImportRowError{}, Sample: []map[string]interface{}{}}
	for i, r := range rows {
		if len(r.Errors) == 0 {
			prev.ValidRows++
		} else {
			prev.ErrorRows++
			if len(prev.Errors) < maxReportedError {
				prev.Errors = append(prev.Errors, api.MemberImportRowError{Row: r.Line, Messages: r.Errors})
			}
		}
		if i < maxPreviewRows {
			prev.Sample = append(prev.Sample, sampleOf(r))
		}
	}
	return prev, nil
}

// CommitImport mem-parse ulang berkas dari token (milik user & org yang sama) lalu menyimpan semua baris valid dalam
// satu transaksi. Ada baris tidak valid -> 422 tanpa menyimpan apa pun. Duplikat dilewati.
func (s *Service) CommitImport(ctx context.Context, c pauth.Claims, token string) (api.MemberImportResult, error) {
	id, err := uuid.Parse(token)
	if err != nil {
		return api.MemberImportResult{}, httpx.Validation("Token impor tidak valid", httpx.FieldError{Field: "import_token", Message: "Token impor tidak valid"})
	}
	f, rc, err := files.NewService(s.d).Open(ctx, c, id)
	if err != nil {
		return api.MemberImportResult{}, err
	}
	defer rc.Close()
	if f.Purpose != importPurpose {
		return api.MemberImportResult{}, httpx.NotFound("Token impor tidak ditemukan")
	}
	data, err := io.ReadAll(io.LimitReader(rc, maxImportBytes+1))
	if err != nil {
		return api.MemberImportResult{}, err
	}
	rows, err := parseImport(data)
	if err != nil {
		return api.MemberImportResult{}, err
	}
	var res api.MemberImportResult
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		repo := repository{q}
		if err := s.markDuplicates(ctx, repo, c.OrgID, rows); err != nil {
			return err
		}
		var errs []httpx.FieldError
		invalid := 0
		for _, r := range rows {
			if len(r.Errors) > 0 {
				invalid++
				if len(errs) < maxReportedError {
					errs = append(errs, httpx.FieldError{Field: fmt.Sprintf("baris %d", r.Line), Message: strings.Join(r.Errors, "; ")})
				}
			}
		}
		if invalid > 0 {
			return httpx.Validation(fmt.Sprintf("Impor dibatalkan: %d baris tidak valid", invalid), errs...)
		}
		res = api.MemberImportResult{}
		for _, r := range rows {
			if r.Dup {
				res.Skipped++
				continue
			}
			p := r.Member
			p.OrgID = c.OrgID
			if _, err := repo.CreateMember(ctx, p); err != nil {
				return err
			}
			res.Created++
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Import, EntityType: "member_import", EntityID: f.ID,
			Summary: fmt.Sprintf("Impor anggota: %d dibuat, %d dilewati", res.Created, res.Skipped),
			Changes: map[string]any{"created": res.Created, "skipped": res.Skipped, "file": f.OriginalName}})
	})
	return res, err
}
