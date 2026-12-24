// Package httpx: helper respons HTTP (envelope sukses, problem+json) dan middleware umum.
package httpx

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/rs/zerolog"
)

// Kode error aplikasi (lihat 00-OVERVIEW §5).
const (
	CodeValidation       = "VALIDATION_ERROR"
	CodeUnauthenticated  = "UNAUTHENTICATED"
	CodeForbidden        = "FORBIDDEN"
	CodeNotFound         = "NOT_FOUND"
	CodeConflict         = "CONFLICT"
	CodeInvalidState     = "INVALID_STATE"
	CodeInternal         = "INTERNAL"
	CodeModuleDisabled   = "MODULE_DISABLED"
	CodeFileTooLarge     = "FILE_TOO_LARGE"
	CodeUnsupportedMedia = "UNSUPPORTED_MEDIA"
	CodeRateLimited      = "RATE_LIMITED"
	CodeOrgNotFound      = "ORG_NOT_FOUND"
	CodeOrgReadonly      = "ORG_READONLY"
	CodeOrgBlocked       = "ORG_BLOCKED"
)

var logger = zerolog.New(os.Stderr).With().Timestamp().Logger()

// SetLogger mengatur logger untuk detail error 500 (dipanggil sekali saat router dirakit).
func SetLogger(l zerolog.Logger) { logger = l }

// FieldError satu kesalahan per-field pada VALIDATION_ERROR.
type FieldError struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

// Problem adalah body application/problem+json.
type Problem struct {
	Type      string       `json:"type"`
	Title     string       `json:"title"`
	Status    int          `json:"status"`
	Code      string       `json:"code"`
	Detail    string       `json:"detail,omitempty"`
	RequestID string       `json:"request_id,omitempty"`
	Errors    []FieldError `json:"errors,omitempty"`
}

// AppError adalah error domain yang dipetakan ke Problem oleh Fail.
type AppError struct {
	Status int
	Code   string
	Title  string
	Detail string
	Errors []FieldError
	Err    error
}

func (e *AppError) Error() string {
	if e.Err != nil {
		return e.Code + ": " + e.Err.Error()
	}
	return e.Code + ": " + e.Detail
}

func (e *AppError) Unwrap() error { return e.Err }

// NewAppError membuat AppError generik.
func NewAppError(status int, code, title, detail string) *AppError {
	return &AppError{Status: status, Code: code, Title: title, Detail: detail}
}

// Validation membuat error 422 VALIDATION_ERROR.
func Validation(detail string, errs ...FieldError) *AppError {
	return &AppError{Status: http.StatusUnprocessableEntity, Code: CodeValidation, Title: "Validation failed", Detail: detail, Errors: errs}
}

// NotFound membuat error 404 NOT_FOUND.
func NotFound(detail string) *AppError {
	return NewAppError(http.StatusNotFound, CodeNotFound, "Not found", detail)
}

// Conflict membuat error 409 CONFLICT.
func Conflict(detail string) *AppError {
	return NewAppError(http.StatusConflict, CodeConflict, "Conflict", detail)
}

// Unauthenticated membuat error 401.
func Unauthenticated(detail string) *AppError {
	return NewAppError(http.StatusUnauthorized, CodeUnauthenticated, "Unauthenticated", detail)
}

// Forbidden membuat error 403.
func Forbidden(detail string) *AppError {
	return NewAppError(http.StatusForbidden, CodeForbidden, "Forbidden", detail)
}

// Internal membungkus error tak terduga sebagai 500 (detail asli tidak bocor ke klien).
func Internal(err error) *AppError {
	return &AppError{Status: http.StatusInternalServerError, Code: CodeInternal, Title: "Internal server error", Err: err}
}

// InvalidState membuat error 409 INVALID_STATE.
func InvalidState(detail string) *AppError {
	return NewAppError(http.StatusConflict, CodeInvalidState, "Invalid state", detail)
}

// ModuleDisabled membuat error 404 MODULE_DISABLED.
func ModuleDisabled(key string) *AppError {
	return NewAppError(http.StatusNotFound, CodeModuleDisabled, "Module disabled", "Modul "+key+" tidak aktif")
}

// OrgNotFound membuat error 404 ORG_NOT_FOUND (host tanpa organisasi aktif).
func OrgNotFound() *AppError {
	return NewAppError(http.StatusNotFound, CodeOrgNotFound, "Organization not found", "Organisasi tidak ditemukan")
}

// OrgReadonly membuat error 403 ORG_READONLY (organisasi hanya baca).
func OrgReadonly() *AppError {
	return NewAppError(http.StatusForbidden, CodeOrgReadonly, "Organization is read-only",
		"Organisasi sedang hanya baca: data bisa dilihat dan diunduh, tidak bisa diubah")
}

// OrgBlocked membuat error 403 ORG_BLOCKED (organisasi dinonaktifkan).
func OrgBlocked() *AppError {
	return NewAppError(http.StatusForbidden, CodeOrgBlocked, "Organization is blocked", "Organisasi ini dinonaktifkan")
}

// RateLimited membuat error 429.
func RateLimited(detail string) *AppError {
	return NewAppError(http.StatusTooManyRequests, CodeRateLimited, "Too many requests", detail)
}

// FileTooLarge membuat error 413.
func FileTooLarge(detail string) *AppError {
	return NewAppError(http.StatusRequestEntityTooLarge, CodeFileTooLarge, "File too large", detail)
}

// UnsupportedMedia membuat error 415.
func UnsupportedMedia(detail string) *AppError {
	return NewAppError(http.StatusUnsupportedMediaType, CodeUnsupportedMedia, "Unsupported media type", detail)
}

// Fail menulis err sebagai problem+json. Pemetaan: *AppError apa adanya; pgx.ErrNoRows -> 404;
// pelanggaran unique (23505) -> 409 CONFLICT; lainnya 500 INTERNAL (detail hanya di log).
func Fail(w http.ResponseWriter, r *http.Request, err error) {
	var ae *AppError
	var pe *pgconn.PgError
	switch {
	case errors.As(err, &ae):
	case errors.Is(err, pgx.ErrNoRows):
		ae = NotFound("Data tidak ditemukan")
	case errors.As(err, &pe) && pe.Code == "23505":
		ae = Conflict("Data dengan nilai yang sama sudah ada")
	default:
		ae = Internal(err)
	}
	if ae.Status >= http.StatusInternalServerError && ae.Err != nil {
		logger.Error().Err(ae.Err).Str("request_id", middleware.GetReqID(r.Context())).Str("path", r.URL.Path).Msg("request gagal")
	}
	WriteProblem(w, r, ae)
}

// WriteProblem menulis AppError sebagai problem+json.
func WriteProblem(w http.ResponseWriter, r *http.Request, ae *AppError) {
	p := Problem{
		Type:      "about:blank",
		Title:     ae.Title,
		Status:    ae.Status,
		Code:      ae.Code,
		Detail:    ae.Detail,
		RequestID: middleware.GetReqID(r.Context()),
		Errors:    ae.Errors,
	}
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(ae.Status)
	_ = json.NewEncoder(w).Encode(p)
}
