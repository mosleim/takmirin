package testutil

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Client klien HTTP tes: mengelola cookie (jar sederhana) dan header CSRF otomatis.
type Client struct {
	env     *Env
	cookies map[string]*http.Cookie
	IP      string      // RemoteAddr (default 192.0.2.1)
	Header  http.Header // header tambahan pada setiap request (mis. X-Forwarded-For)
	Host    string      // header Host; kosong = bawaan httptest (example.com)
}

// NewClient klien tanpa sesi.
func (e *Env) NewClient() *Client {
	return &Client{env: e, cookies: map[string]*http.Cookie{}, IP: "192.0.2.1", Header: http.Header{}}
}

// Response hasil request.
type Response struct {
	*httptest.ResponseRecorder
}

// JSON men-decode body ke v.
func (r *Response) JSON(t *testing.T, v any) {
	t.Helper()
	require.NoError(t, json.Unmarshal(r.Body.Bytes(), v), r.Body.String())
}

// Cookie mengambil Set-Cookie dengan nama tertentu dari respons ini.
func (r *Response) Cookie(name string) *http.Cookie {
	for _, c := range r.Result().Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

// Cookie nilai cookie di jar klien ("" bila tidak ada).
func (c *Client) Cookie(name string) string {
	if ck, ok := c.cookies[name]; ok {
		return ck.Value
	}
	return ""
}

// SetCookie menimpa cookie di jar (untuk skenario reuse token).
func (c *Client) SetCookie(name, value string) {
	c.cookies[name] = &http.Cookie{Name: name, Value: value}
}

func (c *Client) send(req *http.Request) *Response {
	for _, ck := range c.cookies {
		req.AddCookie(&http.Cookie{Name: ck.Name, Value: ck.Value})
	}
	if v := c.Cookie(auth.CookieCSRF); v != "" && req.Header.Get(auth.HeaderCSRF) == "" {
		req.Header.Set(auth.HeaderCSRF, v)
	}
	for k, v := range c.Header {
		req.Header[k] = v
	}
	if c.Host != "" {
		req.Host = c.Host
	}
	req.RemoteAddr = c.IP + ":1234"
	rec := httptest.NewRecorder()
	c.env.Router.ServeHTTP(rec, req)
	for _, ck := range rec.Result().Cookies() {
		if ck.MaxAge < 0 || ck.Value == "" {
			delete(c.cookies, ck.Name)
		} else {
			c.cookies[ck.Name] = ck
		}
	}
	return &Response{rec}
}

// Do mengirim request; body (non-nil) di-encode JSON. path tanpa prefix /api/v1.
func (c *Client) Do(method, path string, body any) *Response {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		require.NoError(c.env.T, err)
		rd = bytes.NewReader(b)
	}
	req := httptest.NewRequest(method, "/api/v1"+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	return c.send(req)
}

// GET dst.
func (c *Client) GET(path string) *Response { return c.Do(http.MethodGet, path, nil) }

// POST dst.
func (c *Client) POST(path string, body any) *Response { return c.Do(http.MethodPost, path, body) }

// PUT dst.
func (c *Client) PUT(path string, body any) *Response { return c.Do(http.MethodPut, path, body) }

// PATCH dst.
func (c *Client) PATCH(path string, body any) *Response { return c.Do(http.MethodPatch, path, body) }

// DELETE dst.
func (c *Client) DELETE(path string) *Response { return c.Do(http.MethodDelete, path, nil) }

// Multipart mengirim multipart/form-data: fields + satu berkas (field "file").
// contentType header bagian berkas sengaja bisa dipalsukan oleh pemanggil.
func (c *Client) Multipart(method, path string, fields map[string]string, filename, contentType string, data []byte) *Response {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	for k, v := range fields {
		require.NoError(c.env.T, mw.WriteField(k, v))
	}
	h := textproto.MIMEHeader{}
	h.Set("Content-Disposition", `form-data; name="file"; filename="`+filename+`"`)
	h.Set("Content-Type", contentType)
	part, err := mw.CreatePart(h)
	require.NoError(c.env.T, err)
	_, _ = part.Write(data)
	require.NoError(c.env.T, mw.Close())
	req := httptest.NewRequest(method, "/api/v1"+path, &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return c.send(req)
}

// Login masuk lewat endpoint sungguhan; gagal bila status bukan 200.
func (c *Client) Login(email, password string) *Response {
	c.env.T.Helper()
	resp := c.POST("/auth/login", map[string]string{"email": email, "password": password})
	require.Equal(c.env.T, http.StatusOK, resp.Code, resp.Body.String())
	return resp
}

// LoginAs membuat user ber-role di org default lalu login; mengembalikan klien ber-sesi.
func (e *Env) LoginAs(role string) (*Client, User) {
	e.T.Helper()
	u := e.CreateUser(role)
	c := e.NewClient()
	c.Login(u.Email, u.Password)
	return c, u
}

// AssertProblem memastikan respons adalah problem+json dengan status & code tertentu.
func AssertProblem(t *testing.T, resp *Response, status int, code string) {
	t.Helper()
	require.Equal(t, status, resp.Code, resp.Body.String())
	require.True(t, strings.HasPrefix(resp.Header().Get("Content-Type"), "application/problem+json"), resp.Header().Get("Content-Type"))
	var p httpx.Problem
	resp.JSON(t, &p)
	require.Equal(t, code, p.Code, resp.Body.String())
	require.Equal(t, status, p.Status)
}
