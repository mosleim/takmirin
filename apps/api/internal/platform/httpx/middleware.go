package httpx

import (
	"net/http"
	"runtime/debug"

	"github.com/rs/zerolog"
)

// Recoverer menangkap panic dan menjawab problem+json 500.
func Recoverer(log zerolog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				if rec := recover(); rec != nil {
					if rec == http.ErrAbortHandler { //nolint:errorlint // sentinel dari net/http
						panic(rec)
					}
					log.Error().Interface("panic", rec).Bytes("stack", debug.Stack()).Msg("panic")
					WriteProblem(w, r, &AppError{Status: http.StatusInternalServerError, Code: CodeInternal, Title: "Internal server error"})
				}
			}()
			next.ServeHTTP(w, r)
		})
	}
}
