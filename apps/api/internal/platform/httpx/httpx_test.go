package httpx

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestOKAndList(t *testing.T) {
	w := httptest.NewRecorder()
	OK(w, map[string]string{"a": "b"})
	require.Equal(t, 200, w.Code)
	require.JSONEq(t, `{"data":{"a":"b"}}`, w.Body.String())

	w = httptest.NewRecorder()
	List(w, nil, Meta{Page: 1, Limit: 20, Total: 0})
	require.JSONEq(t, `{"data":[],"meta":{"page":1,"limit":20,"total":0}}`, w.Body.String())

	w = httptest.NewRecorder()
	Created(w, 1)
	require.Equal(t, 201, w.Code)
}

func TestFail_AppErrorAndUnknown(t *testing.T) {
	r := httptest.NewRequest(http.MethodGet, "/x", nil)

	w := httptest.NewRecorder()
	Fail(w, r, Validation("bad", FieldError{Field: "email", Message: "wajib"}))
	require.Equal(t, 422, w.Code)
	require.Equal(t, "application/problem+json", w.Header().Get("Content-Type"))
	var p Problem
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &p))
	require.Equal(t, CodeValidation, p.Code)
	require.Equal(t, "email", p.Errors[0].Field)

	w = httptest.NewRecorder()
	Fail(w, r, errors.New("rahasia"))
	require.Equal(t, 500, w.Code)
	require.NotContains(t, w.Body.String(), "rahasia")
	require.Contains(t, w.Body.String(), CodeInternal)

	w = httptest.NewRecorder()
	Fail(w, r, NotFound("tidak ada"))
	require.Equal(t, 404, w.Code)
}

func TestPageParams(t *testing.T) {
	cases := []struct {
		q     string
		page  int
		limit int
	}{
		{"", 1, 20},
		{"?page=3&limit=50", 3, 50},
		{"?page=0&limit=-1", 1, 20},
		{"?page=x&limit=999", 1, 100},
	}
	for _, c := range cases {
		r := httptest.NewRequest(http.MethodGet, "/x"+c.q, nil)
		p, l := PageParams(r)
		require.Equal(t, c.page, p, c.q)
		require.Equal(t, c.limit, l, c.q)
	}
}

func TestRecoverer(t *testing.T) {
	h := Recoverer(zerologNop())(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") }))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/", nil))
	require.Equal(t, 500, w.Code)
	require.Equal(t, "application/problem+json", w.Header().Get("Content-Type"))
}
