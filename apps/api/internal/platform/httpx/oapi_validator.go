package httpx

import (
	"context"
	"net/http"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/go-chi/chi/v5/middleware"
	nethttpmiddleware "github.com/oapi-codegen/nethttp-middleware"
)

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
			if statusCode == http.StatusNotFound || statusCode == http.StatusMethodNotAllowed {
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
