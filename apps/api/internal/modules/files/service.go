package files

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	_ "image/gif" // dekoder (hanya untuk DecodeConfig); GIF tidak pernah diterima
	"image/jpeg"
	"image/png"
	"io"
	"strings"
	"time"

	"github.com/disintegration/imaging"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	_ "golang.org/x/image/webp" // dekoder WebP untuk logo

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/rbac"
	"github.com/takmirin/api/internal/platform/storage"
	"github.com/takmirin/api/internal/platform/tenant"
)

const (
	maxLogoPixels = 4096
	logoMaxSide   = 512
)

// Service mengelola tabel files + blob. Modul lain memakainya lewat NewService(d).
type Service struct{ d *app.Deps }

// NewService membuat Service.
func NewService(d *app.Deps) *Service { return &Service{d: d} }

// UploadInput data unggahan klien.
type UploadInput struct {
	Purpose  string
	Filename string
	Data     io.Reader
	IsPublic bool
}

// SaveInput data berkas yang sudah tervalidasi untuk disimpan.
type SaveInput struct {
	OrgID     uuid.UUID
	CreatedBy *uuid.UUID
	Purpose   string
	Name      string
	Mime      string
	Data      []byte
	IsPublic  bool
}

// URL tautan unduh berkas (publik bila is_public).
func URL(f db.File) string {
	if f.IsPublic {
		return "/api/v1/public/files/" + f.ID.String()
	}
	return "/api/v1/files/" + f.ID.String()
}

// Save menulis blob dan baris files + audit di dalam tx pemanggil. Tidak memvalidasi izin/tipe
// (dipakai juga oleh modul untuk berkas buatan sistem: letter_pdf, document_signed, receipt).
func (s *Service) Save(ctx context.Context, tx pgx.Tx, q *db.Queries, in SaveInput) (db.File, error) {
	key := storage.NewKey(in.OrgID, time.Now())
	size, sum, err := s.d.Storage.Put(ctx, key, bytes.NewReader(in.Data))
	if err != nil {
		return db.File{}, fmt.Errorf("files: simpan blob: %w", err)
	}
	f, err := q.InsertFile(ctx, db.InsertFileParams{OrgID: in.OrgID, StorageKey: key, OriginalName: in.Name, MimeType: in.Mime,
		SizeBytes: size, Sha256: sum, Purpose: in.Purpose, IsPublic: in.IsPublic, CreatedBy: in.CreatedBy})
	if err != nil {
		_ = s.d.Storage.Delete(ctx, key)
		return db.File{}, err
	}
	if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "file", EntityID: f.ID,
		Summary: "Mengunggah berkas " + f.OriginalName, Changes: map[string]any{"purpose": f.Purpose, "size_bytes": f.SizeBytes, "mime_type": f.MimeType}}); err != nil {
		_ = s.d.Storage.Delete(ctx, key)
		return db.File{}, err
	}
	return f, nil
}

// Upload memvalidasi (izin per purpose, ukuran, tipe dari isi) lalu menyimpan berkas.
func (s *Service) Upload(ctx context.Context, c pauth.Claims, in UploadInput) (db.File, error) {
	rule, ok := rules[in.Purpose]
	if !ok || !rule.uploadable {
		return db.File{}, httpx.Validation("Purpose tidak dapat diunggah", httpx.FieldError{Field: "purpose", Message: "Purpose tidak dapat diunggah"})
	}
	if !rbac.Can(c.Role, rule.writePerm) {
		return db.File{}, httpx.Forbidden("Anda tidak memiliki izin mengunggah berkas ini")
	}
	data, err := io.ReadAll(io.LimitReader(in.Data, rule.maxBytes+1))
	if err != nil {
		return db.File{}, err
	}
	if int64(len(data)) > rule.maxBytes {
		return db.File{}, httpx.FileTooLarge(fmt.Sprintf("Ukuran berkas maksimal %d KB", rule.maxBytes>>10))
	}
	if len(data) == 0 {
		return db.File{}, httpx.Validation("Berkas kosong", httpx.FieldError{Field: "file", Message: "Berkas kosong"})
	}
	mime, ok := detectMime(data, rule.mimes)
	if !ok {
		return db.File{}, httpx.UnsupportedMedia("Tipe berkas tidak didukung: " + mime)
	}
	name := sanitizeName(in.Filename)
	if in.Purpose == "logo" {
		if data, mime, err = normalizeLogo(data, mime); err != nil {
			return db.File{}, err
		}
	}
	var f db.File
	err = s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		var err error
		f, err = s.Save(ctx, tx, q, SaveInput{OrgID: c.OrgID, CreatedBy: &c.UserID, Purpose: in.Purpose, Name: name,
			Mime: mime, Data: data, IsPublic: in.IsPublic && rule.canPublic || in.Purpose == "logo"})
		return err
	})
	return f, err
}

// normalizeLogo membatasi dimensi (maks 512 px sisi terpanjang) dan meng-encode ulang (membuang metadata).
// WebP dikonversi ke PNG.
func normalizeLogo(data []byte, mime string) ([]byte, string, error) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, "", httpx.UnsupportedMedia("Gambar tidak dapat dibaca")
	}
	if cfg.Width > maxLogoPixels || cfg.Height > maxLogoPixels {
		return nil, "", httpx.Validation("Dimensi gambar terlalu besar", httpx.FieldError{Field: "file", Message: "Maksimal 4096x4096 piksel"})
	}
	img, err := imaging.Decode(bytes.NewReader(data), imaging.AutoOrientation(true))
	if err != nil {
		return nil, "", httpx.UnsupportedMedia("Gambar tidak dapat dibaca")
	}
	if b := img.Bounds(); b.Dx() > logoMaxSide || b.Dy() > logoMaxSide {
		img = imaging.Fit(img, logoMaxSide, logoMaxSide, imaging.Lanczos)
	}
	var buf bytes.Buffer
	if mime == mimeJPEG {
		err = jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85})
		return buf.Bytes(), mimeJPEG, err
	}
	err = png.Encode(&buf, img)
	return buf.Bytes(), mimePNG, err
}

// Get mengambil metadata berkas org.
func (s *Service) Get(ctx context.Context, orgID, id uuid.UUID) (db.File, error) {
	return s.d.Q.GetFile(ctx, db.GetFileParams{OrgID: orgID, ID: id})
}

// Open memberi akses baca ke isi berkas setelah memeriksa org + izin baca per purpose.
func (s *Service) Open(ctx context.Context, c pauth.Claims, id uuid.UUID) (db.File, io.ReadCloser, error) {
	f, err := s.Get(ctx, c.OrgID, id)
	if err != nil {
		return db.File{}, nil, err
	}
	rule := rules[f.Purpose]
	switch rule.readPerm {
	case "":
	case ownerOnly:
		if f.CreatedBy == nil || *f.CreatedBy != c.UserID {
			return db.File{}, nil, httpx.Forbidden("Berkas ini hanya dapat diakses pengunggahnya")
		}
	default:
		if !rbac.Can(c.Role, rule.readPerm) {
			return db.File{}, nil, httpx.Forbidden("Anda tidak memiliki izin mengakses berkas ini")
		}
	}
	rc, err := s.d.Storage.Open(ctx, f.StorageKey)
	if errors.Is(err, storage.ErrNotFound) {
		return db.File{}, nil, httpx.NotFound("Isi berkas tidak ditemukan")
	}
	return f, rc, err
}

// OpenPublic membuka berkas is_public tanpa autentikasi.
func (s *Service) OpenPublic(ctx context.Context, id uuid.UUID) (db.File, io.ReadCloser, error) {
	f, err := s.d.Q.GetPublicFile(ctx, id)
	if err != nil {
		return db.File{}, nil, err
	}
	// Host milik organisasi lain: sama seperti berkas tidak ada. Host tanpa organisasi (domain lama) tetap dilayani.
	if o, ok := tenant.FromContext(ctx); ok && o.ID != f.OrgID {
		return db.File{}, nil, pgx.ErrNoRows
	}
	rc, err := s.d.Storage.Open(ctx, f.StorageKey)
	if errors.Is(err, storage.ErrNotFound) {
		return db.File{}, nil, httpx.NotFound("Isi berkas tidak ditemukan")
	}
	return f, rc, err
}

// Delete soft delete: hanya pembuat atau pemegang izin tulis purpose-nya. Blob fisik dibiarkan.
func (s *Service) Delete(ctx context.Context, c pauth.Claims, id uuid.UUID) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		f, err := q.GetFile(ctx, db.GetFileParams{OrgID: c.OrgID, ID: id})
		if err != nil {
			return err
		}
		isOwner := f.CreatedBy != nil && *f.CreatedBy == c.UserID
		if !isOwner && !rbac.Can(c.Role, rules[f.Purpose].writePerm) {
			return httpx.Forbidden("Anda tidak berhak menghapus berkas ini")
		}
		refs, err := q.CountFileReferences(ctx, db.CountFileReferencesParams{OrgID: c.OrgID, ID: &id})
		if err != nil {
			return err
		}
		if refs > 0 {
			return httpx.Conflict("Berkas masih dipakai (logo organisasi atau tanda tangan pengguna)")
		}
		if _, err := q.SoftDeleteFile(ctx, db.SoftDeleteFileParams{OrgID: c.OrgID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "file", EntityID: id, Summary: "Menghapus berkas " + f.OriginalName})
	})
}

// inlineMime tipe yang aman ditampilkan inline; selainnya diunduh sebagai attachment.
func inlineMime(m string) bool {
	return m == mimePNG || m == mimeJPEG || m == mimeWebP || m == mimePDF
}

func contentDisposition(f db.File) string {
	kind := "attachment"
	if inlineMime(f.MimeType) {
		kind = "inline"
	}
	return kind + "; filename=\"" + strings.ReplaceAll(f.OriginalName, `"`, "") + "\"; filename*=UTF-8''" + urlEscape(f.OriginalName)
}
