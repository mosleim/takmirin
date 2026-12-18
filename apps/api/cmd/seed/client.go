package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"

	"github.com/takmirin/api/internal/platform/auth"
)

// client memanggil router sungguhan di dalam proses (tanpa jaringan): semua entitas dibuat lewat jalur
// handler -> service yang sama dengan produksi, sehingga invarian (nomor, status, audit, kas) terjaga.
type client struct {
	h       http.Handler
	cookies map[string]*http.Cookie
}

func newClient(h http.Handler) *client { return &client{h: h, cookies: map[string]*http.Cookie{}} }

func (c *client) send(req *http.Request) (int, []byte) {
	for _, ck := range c.cookies {
		req.AddCookie(&http.Cookie{Name: ck.Name, Value: ck.Value})
	}
	if v, ok := c.cookies[auth.CookieCSRF]; ok && v.Value != "" {
		req.Header.Set(auth.HeaderCSRF, v.Value)
	}
	req.RemoteAddr = "127.0.0.1:4000"
	rec := httptest.NewRecorder()
	c.h.ServeHTTP(rec, req)
	for _, ck := range rec.Result().Cookies() {
		if ck.MaxAge < 0 || ck.Value == "" {
			delete(c.cookies, ck.Name)
		} else {
			c.cookies[ck.Name] = ck
		}
	}
	return rec.Code, rec.Body.Bytes()
}

// call mengirim JSON; mengembalikan isi "data" respons (objek, larik, atau nil) dan galat bila status >= 300.
func (c *client) call(method, path string, body any) (any, error) {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		rd = bytes.NewReader(b)
	}
	req := httptest.NewRequest(method, "/api/v1"+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	return decode(method, path, req, c)
}

func decode(method, path string, req *http.Request, c *client) (any, error) {
	code, raw := c.send(req)
	if code >= 300 {
		return nil, fmt.Errorf("%s %s -> %d: %s", method, path, code, string(raw))
	}
	if len(raw) == 0 {
		return nil, nil
	}
	var env struct {
		Data any `json:"data"`
	}
	if err := json.Unmarshal(raw, &env); err != nil {
		return nil, fmt.Errorf("%s %s: respons bukan JSON: %w", method, path, err)
	}
	return env.Data, nil
}

// obj memanggil lalu mengharapkan objek.
func (c *client) obj(method, path string, body any) (map[string]any, error) {
	d, err := c.call(method, path, body)
	if err != nil {
		return nil, err
	}
	m, _ := d.(map[string]any)
	return m, nil
}

// id memanggil (biasanya POST) dan mengembalikan data.id.
func (c *client) id(method, path string, body any) (string, error) {
	m, err := c.obj(method, path, body)
	if err != nil {
		return "", err
	}
	s, _ := m["id"].(string)
	if s == "" {
		return "", fmt.Errorf("%s %s: respons tanpa id", method, path)
	}
	return s, nil
}

// upload mengirim multipart: fields + satu berkas pada field "file".
func (c *client) upload(method, path string, fields map[string]string, filename, mime string, data []byte) (map[string]any, error) {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	for k, v := range fields {
		if err := mw.WriteField(k, v); err != nil {
			return nil, err
		}
	}
	h := textproto.MIMEHeader{}
	h.Set("Content-Disposition", `form-data; name="file"; filename="`+filename+`"`)
	h.Set("Content-Type", mime)
	part, err := mw.CreatePart(h)
	if err != nil {
		return nil, err
	}
	if _, err := part.Write(data); err != nil {
		return nil, err
	}
	if err := mw.Close(); err != nil {
		return nil, err
	}
	req := httptest.NewRequest(method, "/api/v1"+path, &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	d, err := decode(method, path, req, c)
	if err != nil {
		return nil, err
	}
	m, _ := d.(map[string]any)
	return m, nil
}

func (c *client) login(email, password string) error {
	_, err := c.call("POST", "/auth/login", map[string]string{"email": email, "password": password})
	return err
}
