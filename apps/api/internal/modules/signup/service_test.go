package signup_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/config"
	"github.com/takmirin/api/internal/modules/signup"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/testutil"
)

const origin = "https://depan.test"

var tokenRe = regexp.MustCompile(`https://depan\.test/verifikasi\?token=([A-Za-z0-9_-]+)`)

func newEnv(t *testing.T, opts ...testutil.Option) *testutil.Env {
	t.Helper()
	return testutil.NewTestEnv(t, append([]testutil.Option{testutil.WithBaseDomain("induk.test"), testutil.WithSignup(origin)}, opts...)...)
}

func form(slug, email string) map[string]any {
	return map[string]any{"org_name": "Masjid Baru", "org_kind": "masjid", "slug": slug, "full_name": "Budi Santoso",
		"email": email, "password": "sandi-rahasia-123"}
}

func with(m map[string]any, k string, v any) map[string]any {
	m[k] = v
	return m
}

func count(t *testing.T, e *testutil.Env, query string, args ...any) (n int) {
	t.Helper()
	require.NoError(t, e.Pool.QueryRow(context.Background(), query, args...).Scan(&n))
	return n
}

func exec(t *testing.T, e *testutil.Env, query string, args ...any) {
	t.Helper()
	_, err := e.Pool.Exec(context.Background(), query, args...)
	require.NoError(t, err)
}

const activeRequests = `SELECT count(*) FROM signup_requests WHERE deleted_at IS NULL AND org_id IS NULL`

type status struct {
	Data struct {
		Available bool   `json:"available"`
		Reason    string `json:"reason"`
	} `json:"data"`
}

func check(t *testing.T, e *testutil.Env, slug string) (bool, string) {
	t.Helper()
	resp := e.NewClient().GET("/public/signup/slug?slug=" + url.QueryEscape(slug))
	require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
	var s status
	resp.JSON(t, &s)
	return s.Data.Available, s.Data.Reason
}

func register(e *testutil.Env, ip string, body map[string]any) *testutil.Response {
	c := e.NewClient()
	c.IP = ip
	return c.POST("/public/signup", body)
}

func ok(t *testing.T, resp *testutil.Response) {
	t.Helper()
	require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
}

func TestValidateSlug(t *testing.T) {
	reserved := []string{"takmirin-api"}
	for _, bad := range []string{"", "ab", "-abc", "abc-", "xn--abc", "a.b", "a_b", "abc def", "Abc", "mésjid", strings.Repeat("a", 41),
		"www", "api", "app", "admin", "mail", "signup", "files", "default-site", "takmirin-api"} {
		assert.Error(t, signup.ValidateSlug(bad, reserved), "harus ditolak: %q", bad)
	}
	for _, good := range []string{"masjid-1", "abc", "123", strings.Repeat("a", 40)} {
		assert.NoError(t, signup.ValidateSlug(good, reserved), good)
	}
}

func TestSignup_StoresRequestAndSendsOneEmail(t *testing.T) {
	e := newEnv(t)
	orgs := count(t, e, `SELECT count(*) FROM organizations`)
	users := count(t, e, `SELECT count(*) FROM users`)

	ok(t, register(e, "192.0.2.1", form("masjid-baru", "budi@contoh.test")))

	assert.Equal(t, orgs, count(t, e, `SELECT count(*) FROM organizations`), "belum ada organisasi")
	assert.Equal(t, users, count(t, e, `SELECT count(*) FROM users`))
	require.Len(t, e.Mail.Sent, 1)
	m := e.Mail.Sent[0]
	assert.Equal(t, "budi@contoh.test", m.To)
	for _, body := range []string{m.Text, m.HTML} {
		for _, want := range []string{"budi@contoh.test", "masjid-baru.induk.test", "24 jam", "abaikan", "kata sandi yang Anda isi saat mendaftar"} {
			assert.Contains(t, body, want)
		}
		assert.NotContains(t, body, "sandi-rahasia-123")
	}
	found := tokenRe.FindStringSubmatch(m.Text)
	require.Len(t, found, 2, m.Text)
	assert.Contains(t, m.HTML, found[0])

	var hash, tokenHash string
	var ttl float64
	require.NoError(t, e.Pool.QueryRow(context.Background(),
		`SELECT password_hash, token_hash, extract(epoch FROM expires_at - created_at) FROM signup_requests`).Scan(&hash, &tokenHash, &ttl))
	valid, err := auth.Verify("sandi-rahasia-123", hash)
	require.NoError(t, err)
	assert.True(t, valid, "yang tersimpan hash Argon2 sandi")
	assert.Equal(t, auth.HashToken(found[1]), tokenHash, "hanya hash token yang tersimpan")
	assert.InDelta(t, 24*3600, ttl, 60)
}

func TestSignup_NormalizesSlugAndEmail(t *testing.T) {
	e := newEnv(t)
	body := form("  Masjid-Baru ", "  Budi@Contoh.TEST ")
	body["org_name"], body["full_name"] = "  Masjid Baru  ", " Budi "
	ok(t, register(e, "192.0.2.1", body))
	assert.Equal(t, 1, count(t, e, `SELECT count(*) FROM signup_requests
		WHERE slug = 'masjid-baru' AND email::text = 'budi@contoh.test' AND org_name = 'Masjid Baru' AND full_name = 'Budi'`))
	assert.Equal(t, "budi@contoh.test", e.Mail.Sent[0].To)

	available, reason := check(t, e, " MASJID-BARU ")
	assert.False(t, available)
	assert.NotEmpty(t, reason)
}

func TestSignup_RejectsInvalidInput(t *testing.T) {
	e := newEnv(t)
	cases := map[string]map[string]any{
		"nama berisi baris baru":     with(form("masjid-a", "a@contoh.test"), "org_name", "Masjid\r\nBcc: korban@contoh.test"),
		"nama admin pemisah baris":   with(form("masjid-a", "a@contoh.test"), "full_name", "Budi\u2028Klik di sini"),
		"nama admin pembalik arah":   with(form("masjid-a", "a@contoh.test"), "full_name", "Budi\u202eidub"),
		"nama organisasi bertautan":  with(form("masjid-a", "a@contoh.test"), "org_name", "Klik http://jahat.test"),
		"nama admin bertautan":       with(form("masjid-a", "a@contoh.test"), "full_name", "Buka WWW.jahat.test"),
		"nama skema lain":            with(form("masjid-a", "a@contoh.test"), "org_name", "FTP://jahat"),
		"nama hanya spasi":           with(form("masjid-a", "a@contoh.test"), "org_name", "   "),
		"nama terlalu panjang":       with(form("masjid-a", "a@contoh.test"), "org_name", strings.Repeat("n", 121)),
		"nama admin terlalu panjang": with(form("masjid-a", "a@contoh.test"), "full_name", strings.Repeat("n", 101)),
		"jenis tak dikenal":          with(form("masjid-a", "a@contoh.test"), "org_kind", "lain"),
		"email bernama tampilan":     form("masjid-a", "Budi <a@contoh.test>"),
		"email ganda":                form("masjid-a", "a@contoh.test,b@contoh.test"),
		"email baris baru":           form("masjid-a", "a@contoh.test\nb@contoh.test"),
		"email tanpa domain":         form("masjid-a", "budi"),
		"sandi 11 karakter":          with(form("masjid-a", "a@contoh.test"), "password", "12345678901"),
		"alamat terlarang":           form("signup", "a@contoh.test"),
		"alamat tidak sah":           form("-abc", "a@contoh.test"),
		"field tak dikenal":          with(form("masjid-a", "a@contoh.test"), "role", "super_admin"),
	}
	i := 0
	for name, body := range cases {
		i++
		resp := register(e, fmt.Sprintf("198.51.100.%d", i), body)
		assert.Equal(t, http.StatusUnprocessableEntity, resp.Code, "%s: %s", name, resp.Body.String())
	}
	assert.Zero(t, count(t, e, `SELECT count(*) FROM signup_requests`))
	assert.Empty(t, e.Mail.Sent)
}

func TestSignup_AcceptsDottedNames(t *testing.T) {
	e := newEnv(t)
	body := with(form("masjid-baru", "budi@contoh.test"), "full_name", "H.Abdul Wahid, S.Ag.")
	body["org_name"] = "Masjid Al.Ikhlas: RW 03 // Blok B"
	ok(t, register(e, "192.0.2.1", body))
}

// Peminta anonim bisa menulis apa saja di nama (domain polos pun ditautkan klien email): email dari domain
// pengelola hanya memuat alamat penerima, alamat organisasi, dan tautan.
func TestSignup_MailHasNoCallerText(t *testing.T) {
	e := newEnv(t)
	body := with(form("masjid-baru", "budi@contoh.test"), "org_name", `Menang undian di jahat.test <img src=x>`)
	body["full_name"] = `Segera buka penipu.test`
	ok(t, register(e, "192.0.2.1", body))
	m := e.Mail.Sent[0]
	for _, part := range []string{m.Subject, m.Text, m.HTML} {
		for _, bad := range []string{"jahat", "penipu", "undian", "Segera", "<img", "&lt;img"} {
			assert.NotContains(t, part, bad)
		}
	}
	for _, part := range []string{m.Text, m.HTML} {
		assert.Contains(t, part, "budi@contoh.test")
		assert.Contains(t, part, "masjid-baru.induk.test")
		assert.Contains(t, part, "/verifikasi?token=")
		assert.Contains(t, part, "Jika Anda tidak merasa mendaftar, abaikan email ini.")
	}
}

func TestSignup_SlugTaken(t *testing.T) {
	e := newEnv(t, testutil.WithTrustedProxy(""), func(c *config.Config) { c.ReservedSlugs = []string{"takmirin-api"} })
	off := e.CreateOrg("sudah-mati", "masjid")
	exec(t, e, `UPDATE organizations SET deleted_at = now() WHERE id = $1`, off)
	ok(t, register(e, "192.0.2.1", form("ditahan", "lain@contoh.test")))

	for i, tc := range []struct {
		slug   string
		status int
		code   string
	}{
		{testutil.DefaultSlug, http.StatusConflict, "CONFLICT"},
		{"sudah-mati", http.StatusConflict, "CONFLICT"},
		{"ditahan", http.StatusConflict, "CONFLICT"},
		{"takmirin-api", http.StatusUnprocessableEntity, "VALIDATION_ERROR"},
		{"www", http.StatusUnprocessableEntity, "VALIDATION_ERROR"},
	} {
		testutil.AssertProblem(t, register(e, fmt.Sprintf("198.51.100.%d", i), form(tc.slug, "budi@contoh.test")), tc.status, tc.code)
		available, reason := check(t, e, tc.slug)
		assert.False(t, available, tc.slug)
		assert.NotEmpty(t, reason, tc.slug)
	}
	assert.Len(t, e.Mail.Sent, 1)
	assert.Equal(t, 1, count(t, e, activeRequests))

	available, reason := check(t, e, "masih-kosong")
	assert.True(t, available)
	assert.Empty(t, reason)
}

func TestSignup_SameEmailAndSlugReplaces(t *testing.T) {
	e := newEnv(t)
	ok(t, register(e, "192.0.2.1", form("masjid-baru", "budi@contoh.test")))
	ok(t, register(e, "192.0.2.1", form("Masjid-Baru", "BUDI@contoh.test")))

	require.Len(t, e.Mail.Sent, 2)
	assert.Equal(t, 1, count(t, e, activeRequests))
	first := tokenRe.FindStringSubmatch(e.Mail.Sent[0].Text)[1]
	second := tokenRe.FindStringSubmatch(e.Mail.Sent[1].Text)[1]
	assert.NotEqual(t, first, second)
	assert.Zero(t, count(t, e, activeRequests+` AND token_hash = $1`, auth.HashToken(first)), "token pertama tidak berlaku")
	assert.Equal(t, 1, count(t, e, activeRequests+` AND token_hash = $1`, auth.HashToken(second)))
}

func TestSignup_ExpiredRequestReleasesSlug(t *testing.T) {
	e := newEnv(t)
	ok(t, register(e, "192.0.2.1", form("masjid-baru", "lama@contoh.test")))
	exec(t, e, `UPDATE signup_requests SET expires_at = now() - interval '1 second'`)
	available, _ := check(t, e, "masjid-baru")
	assert.True(t, available)
	ok(t, register(e, "192.0.2.1", form("masjid-baru", "baru@contoh.test")))
	assert.Equal(t, 1, count(t, e, activeRequests))
}

func TestSignup_SendFailureReleasesSlug(t *testing.T) {
	e := newEnv(t)
	e.Mail.Fail = errors.New("resend mati")
	testutil.AssertProblem(t, register(e, "192.0.2.1", form("masjid-baru", "budi@contoh.test")), http.StatusInternalServerError, "INTERNAL")
	assert.Zero(t, count(t, e, activeRequests))
	available, _ := check(t, e, "masjid-baru")
	assert.True(t, available)

	e.Mail.Fail = nil
	ok(t, register(e, "192.0.2.1", form("masjid-baru", "lain@contoh.test")))
}

func TestSignup_ConcurrentSameSlug(t *testing.T) {
	e := newEnv(t)
	var won, lost atomic.Int32
	var wg sync.WaitGroup
	for i := range 6 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			switch register(e, fmt.Sprintf("198.51.100.%d", i), form("rebutan", fmt.Sprintf("u%d@contoh.test", i))).Code {
			case http.StatusOK:
				won.Add(1)
			case http.StatusConflict:
				lost.Add(1)
			}
		}()
	}
	wg.Wait()
	assert.EqualValues(t, 1, won.Load())
	assert.EqualValues(t, 5, lost.Load())
}

func TestSignup_RateLimitPerIP(t *testing.T) {
	e := newEnv(t)
	for i := range 5 {
		ok(t, register(e, "192.0.2.7", form(fmt.Sprintf("masjid-%d", i), fmt.Sprintf("u%d@contoh.test", i))))
	}
	testutil.AssertProblem(t, register(e, "192.0.2.7", form("masjid-6", "budi@contoh.test")), http.StatusTooManyRequests, "RATE_LIMITED")

	// Tanpa TRUSTED_PROXY, header penerusan tidak dipercaya.
	c := e.NewClient()
	c.IP = "192.0.2.7"
	c.Header.Set("X-Forwarded-For", "203.0.113.9")
	c.Header.Set("X-Real-IP", "203.0.113.9")
	testutil.AssertProblem(t, c.POST("/public/signup", form("masjid-7", "budi@contoh.test")), http.StatusTooManyRequests, "RATE_LIMITED")

	ok(t, register(e, "192.0.2.8", form("masjid-8", "u8@contoh.test")))
}

func TestSignup_RateLimitBehindTrustedProxy(t *testing.T) {
	e := newEnv(t, testutil.WithTrustedProxy("10.0.0.1"))
	post := func(client, slug string) *testutil.Response {
		c := e.NewClient()
		c.IP = "10.0.0.1"
		c.Header.Set("X-Real-IP", client)
		return c.POST("/public/signup", form(slug, slug+"@contoh.test"))
	}
	for i := range 5 {
		ok(t, post("203.0.113.1", fmt.Sprintf("masjid-%d", i)))
	}
	assert.Equal(t, http.StatusTooManyRequests, post("203.0.113.1", "masjid-5").Code)
	ok(t, post("203.0.113.2", "masjid-6"))
}

func TestSignup_RateLimitIPv6Prefix(t *testing.T) {
	e := newEnv(t)
	for i := range 5 {
		ok(t, register(e, fmt.Sprintf("[2001:db8:1:2::%d]", i+1), form(fmt.Sprintf("masjid-%d", i), fmt.Sprintf("u%d@contoh.test", i))))
	}
	assert.Equal(t, http.StatusTooManyRequests, register(e, "[2001:db8:1:2:ffff::1]", form("masjid-5", "budi@contoh.test")).Code)
	ok(t, register(e, "[2001:db8:1:3::1]", form("masjid-6", "u6@contoh.test")))
}

func TestSignup_DailyLimit(t *testing.T) {
	e := newEnv(t, func(c *config.Config) { c.SignupDailyLimit = 3 })
	var done, limited atomic.Int32
	var wg sync.WaitGroup
	for i := range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			switch register(e, fmt.Sprintf("198.51.100.%d", i), form(fmt.Sprintf("masjid-%d", i), "budi@contoh.test")).Code {
			case http.StatusOK:
				done.Add(1)
			case http.StatusTooManyRequests:
				limited.Add(1)
			}
		}()
	}
	wg.Wait()
	assert.EqualValues(t, 3, done.Load())
	assert.EqualValues(t, 5, limited.Load())
	assert.Len(t, e.Mail.Sent, 3)

	exec(t, e, `UPDATE signup_requests SET created_at = now() - interval '25 hours'`)
	ok(t, register(e, "203.0.113.1", form("masjid-esok", "budi@contoh.test")))
}

func TestSignupSlug_RateLimit(t *testing.T) {
	e := newEnv(t)
	for range 60 {
		check(t, e, "apa-saja")
	}
	testutil.AssertProblem(t, e.NewClient().GET("/public/signup/slug?slug=apa-saja"), http.StatusTooManyRequests, "RATE_LIMITED")
}

func TestSignup_Disabled(t *testing.T) {
	e := testutil.NewTestEnv(t, testutil.WithBaseDomain("induk.test"), testutil.WithMail())
	c := e.NewClient()
	for _, resp := range []*testutil.Response{
		c.GET("/public/signup/slug?slug=masjid-baru"),
		c.GET("/public/signup/slug"),
		c.POST("/public/signup", form("masjid-baru", "budi@contoh.test")),
		c.POST("/public/signup", map[string]any{}),
		c.POST("/public/signup/verify", map[string]any{"token": "x"}),
	} {
		testutil.AssertProblem(t, resp, http.StatusNotFound, "NOT_FOUND")
	}
	c.Header.Set("Origin", origin)
	c.Header.Set("Access-Control-Request-Method", "POST")
	resp := c.Do(http.MethodOptions, "/public/signup", nil)
	assert.Equal(t, http.StatusNotFound, resp.Code)
	assert.Empty(t, resp.Header().Get("Access-Control-Allow-Origin"))
	assert.Empty(t, e.Mail.Sent)
}

func TestSignup_CORS(t *testing.T) {
	e := newEnv(t)
	preflight := func(from, path string) *testutil.Response {
		c := e.NewClient()
		c.Header.Set("Origin", from)
		c.Header.Set("Access-Control-Request-Method", "POST")
		c.Header.Set("Access-Control-Request-Headers", "content-type")
		return c.Do(http.MethodOptions, path, nil)
	}
	for _, path := range []string{"/public/signup", "/public/signup/slug", "/public/signup/verify"} {
		resp := preflight(origin, path)
		require.Equal(t, http.StatusNoContent, resp.Code, path)
		h := resp.Header()
		assert.Equal(t, origin, h.Get("Access-Control-Allow-Origin"))
		assert.Equal(t, "GET, POST", h.Get("Access-Control-Allow-Methods"))
		assert.Equal(t, "Content-Type", h.Get("Access-Control-Allow-Headers"))
		assert.Empty(t, h.Get("Access-Control-Allow-Credentials"))
		assert.Contains(t, h.Values("Vary"), "Origin")
	}
	for _, from := range []string{"https://jahat.test", "https://depan.test.jahat.test", "http://depan.test", "null"} {
		assert.Empty(t, preflight(from, "/public/signup").Header().Get("Access-Control-Allow-Origin"), from)
	}
	for _, path := range []string{"/auth/login", "/public/signupx", "/public/default-site"} {
		assert.Empty(t, preflight(origin, path).Header().Get("Access-Control-Allow-Origin"), path)
	}

	// Respons sungguhan, termasuk galat, juga harus terbaca halaman depan.
	c := e.NewClient()
	c.Header.Set("Origin", origin)
	for _, resp := range []*testutil.Response{
		c.POST("/public/signup", form("masjid-baru", "budi@contoh.test")),
		c.POST("/public/signup", form("www", "budi@contoh.test")),
	} {
		assert.Equal(t, origin, resp.Header().Get("Access-Control-Allow-Origin"), resp.Body.String())
		assert.Empty(t, resp.Header().Get("Access-Control-Allow-Credentials"))
	}
}

func TestSignup_Turnstile(t *testing.T) {
	var mu sync.Mutex
	var seen []url.Values
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, r.ParseForm())
		mu.Lock()
		seen = append(seen, r.PostForm)
		mu.Unlock()
		if r.PostForm.Get("response") == "rusak" {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"success": r.PostForm.Get("response") == "baik"})
	}))
	defer fake.Close()
	e := newEnv(t, func(c *config.Config) { c.TurnstileSecretKey, c.TurnstileVerifyURL = "kunci-rahasia", fake.URL })

	body := form("masjid-baru", "budi@contoh.test")
	testutil.AssertProblem(t, register(e, "192.0.2.1", body), http.StatusUnprocessableEntity, "VALIDATION_ERROR")
	assert.Empty(t, seen, "token kosong tidak perlu ditanyakan")
	testutil.AssertProblem(t, register(e, "192.0.2.2", with(body, "turnstile_token", "palsu")), http.StatusUnprocessableEntity, "VALIDATION_ERROR")
	resp := register(e, "192.0.2.3", with(body, "turnstile_token", "rusak"))
	testutil.AssertProblem(t, resp, http.StatusInternalServerError, "INTERNAL")
	assert.NotContains(t, resp.Body.String(), "kunci-rahasia")
	assert.Zero(t, count(t, e, `SELECT count(*) FROM signup_requests`))
	assert.Empty(t, e.Mail.Sent)

	ok(t, register(e, "192.0.2.4", with(body, "turnstile_token", "baik")))
	last := seen[len(seen)-1]
	assert.Equal(t, url.Values{"secret": {"kunci-rahasia"}, "response": {"baik"}, "remoteip": {"192.0.2.4"}}, last)
}

func TestSignup_LimitPerEmail(t *testing.T) {
	e := newEnv(t)
	post := func(i int, email string) *testutil.Response {
		return register(e, fmt.Sprintf("198.51.100.%d", i), form(fmt.Sprintf("masjid-%d", i), email))
	}
	// Baris yang kiriman emailnya gagal (terhapus) tetap dihitung.
	e.Mail.Fail = errors.New("resend mati")
	require.Equal(t, http.StatusInternalServerError, post(0, "korban@contoh.test").Code)
	e.Mail.Fail = nil
	for i := 1; i < 5; i++ {
		ok(t, post(i, "korban@contoh.test"))
	}
	testutil.AssertProblem(t, post(5, "korban@contoh.test"), http.StatusTooManyRequests, "RATE_LIMITED")
	testutil.AssertProblem(t, post(6, " KORBAN@contoh.test "), http.StatusTooManyRequests, "RATE_LIMITED")
	assert.Len(t, e.Mail.Sent, 4)
	ok(t, post(7, "lain@contoh.test"))

	exec(t, e, `UPDATE signup_requests SET created_at = now() - interval '25 hours'`)
	ok(t, post(8, "korban@contoh.test"))
}

func TestSignup_LimitPerEmailConcurrent(t *testing.T) {
	e := newEnv(t)
	var done atomic.Int32
	var wg sync.WaitGroup
	for i := range 9 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if register(e, fmt.Sprintf("198.51.100.%d", i), form(fmt.Sprintf("masjid-%d", i), "korban@contoh.test")).Code == http.StatusOK {
				done.Add(1)
			}
		}()
	}
	wg.Wait()
	assert.EqualValues(t, 5, done.Load())
}

func TestSignup_InvalidInputDoesNotUseAllowance(t *testing.T) {
	e := newEnv(t)
	for range 8 {
		require.Equal(t, http.StatusUnprocessableEntity, register(e, "192.0.2.7", form("www", "budi@contoh.test")).Code)
	}
	ok(t, register(e, "192.0.2.7", form("masjid-baru", "budi@contoh.test")))
}

// Permintaan yang pasti ditolak tidak boleh sampai ke hash Argon2 maupun kunci pendaftaran: selama kunci itu
// dipegang pihak lain, jawabannya tetap keluar.
func TestSignup_RejectsBeforeTakingTheLock(t *testing.T) {
	e := newEnv(t, func(c *config.Config) { c.SignupDailyLimit = 6 })
	for i := range 5 {
		ok(t, register(e, fmt.Sprintf("198.51.100.%d", i), form(fmt.Sprintf("masjid-%d", i), "korban@contoh.test")))
	}
	ctx := context.Background()
	tx, err := e.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('takmirin:signup'))`)
	require.NoError(t, err)

	rejected := func(ip, slug, email string) int {
		res := make(chan int, 1)
		go func() { res <- register(e, ip, form(slug, email)).Code }()
		select {
		case code := <-res:
			return code
		case <-time.After(5 * time.Second):
			_ = tx.Rollback(ctx)
			<-res
			t.Fatalf("%s %s: menunggu kunci pendaftaran", slug, email)
			return 0
		}
	}
	assert.Equal(t, http.StatusTooManyRequests, rejected("203.0.113.1", "masjid-lain", "korban@contoh.test"), "batas email")
	assert.Equal(t, http.StatusConflict, rejected("203.0.113.2", testutil.DefaultSlug, "lain@contoh.test"), "alamat terpakai")
	exec(t, e, `INSERT INTO signup_requests (org_name, org_kind, slug, full_name, email, password_hash, token_hash, expires_at)
		VALUES ('X', 'umum', 'isi-kuota', 'X', 'x@contoh.test', 'x', 'x', now())`)
	assert.Equal(t, http.StatusTooManyRequests, rejected("203.0.113.3", "masjid-lain", "lain@contoh.test"), "batas harian")
}
