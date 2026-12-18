// Package httpx: helper respons HTTP (envelope sukses, problem+json) dan middleware umum.
package httpx

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5/middleware"
)

// Kode error aplikasi (lihat 00-OVERVIEW §5).
const (
	CodeValidation      = "VALIDATION_ERROR"
	CodeUnauthenticated = "UNAUTHENTICATED"
	CodeForbidden       = "FORBIDDEN"
	CodeNotFound        = "NOT_FOUND"
	CodeConflict        = "CONFLICT"
	CodeInvalidState    = "INVALID_STATE"
	CodeInternal        = "INTERNAL"
	CodeNotImplemented  = "NOT_IMPLEMENTED"
)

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

// Fail menulis err sebagai problem+json. Error non-AppError menjadi 500 INTERNAL.
func Fail(w http.ResponseWriter, r *http.Request, err error) {
	var ae *AppError
	if !errors.As(err, &ae) {
		ae = Internal(err)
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
