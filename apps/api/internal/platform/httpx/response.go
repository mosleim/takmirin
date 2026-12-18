package httpx

import (
	"encoding/json"
	"net/http"
	"strconv"
)

// Meta adalah metadata paginasi pada respons list.
type Meta struct {
	Page  int `json:"page"`
	Limit int `json:"limit"`
	Total int `json:"total"`
}

type envelope struct {
	Data any   `json:"data"`
	Meta *Meta `json:"meta,omitempty"`
}

func write(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// OK menulis 200 {"data": data}.
func OK(w http.ResponseWriter, data any) { write(w, http.StatusOK, envelope{Data: data}) }

// Created menulis 201 {"data": data}.
func Created(w http.ResponseWriter, data any) { write(w, http.StatusCreated, envelope{Data: data}) }

// NoContent menulis 204 tanpa isi.
func NoContent(w http.ResponseWriter) { w.WriteHeader(http.StatusNoContent) }

// Bind men-decode body JSON ke v (bentuk sudah divalidasi OpenAPI; ini hanya memindahkan ke struct).
func Bind(r *http.Request, v any) error {
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		return Validation("Body JSON tidak valid")
	}
	return nil
}

// List menulis 200 {"data": [...], "meta": {...}}. data nil menjadi [].
func List(w http.ResponseWriter, data any, meta Meta) {
	if data == nil {
		data = []any{}
	}
	write(w, http.StatusOK, envelope{Data: data, Meta: &meta})
}

// Batas paginasi (lihat 00-OVERVIEW §5).
const (
	DefaultLimit = 20
	MaxLimit     = 100
)

// PageParams membaca ?page dan ?limit; nilai tidak valid jatuh ke default, limit dibatasi MaxLimit.
func PageParams(r *http.Request) (page, limit int) {
	page, limit = 1, DefaultLimit
	if v, err := strconv.Atoi(r.URL.Query().Get("page")); err == nil && v >= 1 {
		page = v
	}
	if v, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && v >= 1 {
		limit = v
	}
	if limit > MaxLimit {
		limit = MaxLimit
	}
	return page, limit
}

func jsonEncode(w http.ResponseWriter, v any) error { return json.NewEncoder(w).Encode(v) }
