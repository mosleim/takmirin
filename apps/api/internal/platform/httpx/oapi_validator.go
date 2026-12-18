package httpx

import (
	"context"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/go-chi/chi/v5/middleware"
	nethttpmiddleware "github.com/oapi-codegen/nethttp-middleware"
)

func init() {
	// Bagian berkas multipart membawa Content-Type buatan klien; validator butuh dekoder agar tidak menolak
	// dengan 422. Tipe sebenarnya diperiksa dari isi oleh modul files (415 bila tidak diizinkan).
	// Field multipart non-berkas bertipe text/plain: ubah ke boolean/angka sesuai skema (kin-openapi hanya mengembalikan string).
	openapi3filter.RegisterBodyDecoder("text/plain", func(r io.Reader, _ http.Header, schema *openapi3.SchemaRef, _ openapi3filter.EncodingFn) (any, error) {
		b, err := io.ReadAll(r)
		if err != nil {
			return nil, err
		}
		str := string(b)
		if schema != nil && schema.Value != nil {
			switch {
			case schema.Value.Type.Is("boolean"):
				if v, err := strconv.ParseBool(str); err == nil {
					return v, nil
				}
			case schema.Value.Type.Is("integer"):
				if v, err := strconv.ParseInt(str, 10, 64); err == nil {
					return v, nil
				}
			case schema.Value.Type.Is("number"):
				if v, err := strconv.ParseFloat(str, 64); err == nil {
					return v, nil
				}
			}
		}
		return str, nil
	})
	for _, ct := range []string{"application/pdf", "image/png", "image/jpeg", "image/webp", "text/csv", "application/vnd.ms-excel",
		"application/vnd.openxmlformats-officedocument.presentationml.presentation",
		"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"} {
		openapi3filter.RegisterBodyDecoder(ct, openapi3filter.FileBodyDecoder)
	}
}

// OapiValidator memvalidasi request terhadap spec ter-embed. Auth no-op (ditangani middleware 04).
// Pelanggaran dipetakan ke problem VALIDATION_ERROR (422); rute di luar spec menjadi 404 NOT_FOUND.
// Header X-Request-Id diisi di sini karena ErrorHandler library tidak menerima *http.Request.
func OapiValidator(spec *openapi3.T) func(http.Handler) http.Handler {
	validate := nethttpmiddleware.OapiRequestValidatorWithOptions(spec, &nethttpmiddleware.Options{
		Options: openapi3filter.Options{
			AuthenticationFunc: func(context.Context, *openapi3filter.AuthenticationInput) error { return nil },
		},
		ErrorHandler: func(w http.ResponseWriter, message string, statusCode int) {
			p := Problem{Type: "about:blank", RequestID: w.Header().Get("X-Request-Id")}
			if strings.Contains(message, "request body too large") {
				p.Title, p.Status, p.Code, p.Detail = "File too large", http.StatusRequestEntityTooLarge, CodeFileTooLarge, "Ukuran permintaan melebihi batas"
			} else if statusCode == http.StatusNotFound || statusCode == http.StatusMethodNotAllowed {
				p.Title, p.Status, p.Code, p.Detail = "Not found", http.StatusNotFound, CodeNotFound, "Rute tidak ada di kontrak API"
			} else {
				p.Title, p.Status, p.Code, p.Detail = "Validation failed", http.StatusUnprocessableEntity, CodeValidation, message
			}
			w.Header().Set("Content-Type", "application/problem+json")
			w.WriteHeader(p.Status)
			_ = jsonEncode(w, p)
		},
	})
	return func(next http.Handler) http.Handler {
		inner := validate(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if id := middleware.GetReqID(r.Context()); id != "" {
				w.Header().Set("X-Request-Id", id)
			}
			inner.ServeHTTP(w, r)
		})
	}
}
