package signup_test

import (
	"context"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/config"
	"github.com/takmirin/api/internal/modules/signup"
	"github.com/takmirin/api/internal/platform/testutil"
)

const msgInvalidLink = "Tautan tidak berlaku"

// signupToken mendaftar lalu mengambil token dari email terakhir.
func signupToken(t *testing.T, e *testutil.Env, slug, email string) string {
	t.Helper()
	ok(t, register(e, "192.0.2.1", form(slug, email)))
	found := tokenRe.FindStringSubmatch(e.Mail.Sent[len(e.Mail.Sent)-1].Text)
	require.Len(t, found, 2)
	return found[1]
}

func verify(e *testutil.Env, token string) *testutil.Response {
	return e.NewClient().POST("/public/signup/verify", map[string]any{"token": token})
}

func assertInvalidLink(t *testing.T, resp *testutil.Response) {
	t.Helper()
	testutil.AssertProblem(t, resp, http.StatusConflict, "INVALID_STATE")
	assert.Contains(t, resp.Body.String(), msgInvalidLink)
}

// totals: jumlah organisasi dan pengguna, untuk memastikan tidak ada yang dibuat setengah jadi.
func totals(t *testing.T, e *testutil.Env) [2]int {
	t.Helper()
	return [2]int{count(t, e, `SELECT count(*) FROM organizations`), count(t, e, `SELECT count(*) FROM users`)}
}

type verified struct {
	Data struct {
		Slug     string `json:"slug"`
		LoginURL string `json:"login_url"`
	} `json:"data"`
}

func TestVerify_CreatesOrgAndAdminCanLogin(t *testing.T) {
	e := newEnv(t, func(c *config.Config) { c.PublicBaseURL = "http://induk.test:8080" })
	before := totals(t, e)
	token := signupToken(t, e, "masjid-baru", "budi@contoh.test")

	resp := verify(e, token)
	ok(t, resp)
	var v verified
	resp.JSON(t, &v)
	assert.Equal(t, "masjid-baru", v.Data.Slug)
	assert.Equal(t, "http://masjid-baru.induk.test:8080/login", v.Data.LoginURL)
	assert.Equal(t, [2]int{before[0] + 1, before[1] + 1}, totals(t, e))

	c := e.NewClient()
	c.Host = "masjid-baru.induk.test:8080"
	login := c.Login("budi@contoh.test", "sandi-rahasia-123")
	assert.Contains(t, login.Body.String(), `"super_admin"`)

	assert.Equal(t, 1, count(t, e, `SELECT count(*) FROM signup_requests s JOIN organizations o ON o.id = s.org_id
		WHERE o.slug = 'masjid-baru' AND o.name = 'Masjid Baru' AND o.kind = 'masjid' AND s.password_hash = ''`),
		"permintaan menunjuk organisasinya dan tidak lagi menyimpan hash sandi")
	assert.Equal(t, 2, count(t, e, `SELECT count(*) FROM audit_logs a JOIN organizations o ON o.id = a.org_id
		WHERE o.slug = 'masjid-baru' AND a.actor_user_id IS NULL AND a.summary LIKE '%lewat pendaftaran mandiri'`))
}

func TestVerify_SecondClickAndBadTokens(t *testing.T) {
	e := newEnv(t)
	token := signupToken(t, e, "masjid-baru", "budi@contoh.test")
	ok(t, verify(e, token))
	after := totals(t, e)

	assertInvalidLink(t, verify(e, token))
	assertInvalidLink(t, verify(e, "token-ngawur"))

	expired := signupToken(t, e, "masjid-lain", "lain@contoh.test")
	exec(t, e, `UPDATE signup_requests SET expires_at = now() - interval '1 second' WHERE org_id IS NULL`)
	assertInvalidLink(t, verify(e, expired))

	// Tautan yang digantikan pendaftaran ulang, dan yang sudah dibersihkan.
	old := signupToken(t, e, "masjid-tiga", "tiga@contoh.test")
	signupToken(t, e, "masjid-tiga", "tiga@contoh.test")
	assertInvalidLink(t, verify(e, old))
	assert.Equal(t, after, totals(t, e))

	testutil.AssertProblem(t, verify(e, ""), http.StatusUnprocessableEntity, "VALIDATION_ERROR")
}

func TestVerify_SlugTakenMeanwhile(t *testing.T) {
	e := newEnv(t)
	token := signupToken(t, e, "masjid-baru", "budi@contoh.test")
	off := signupToken(t, e, "masjid-mati", "mati@contoh.test")
	e.CreateOrg("masjid-baru", "masjid")
	exec(t, e, `UPDATE organizations SET deleted_at = now() WHERE id = $1`, e.CreateOrg("masjid-mati", "masjid"))
	before, audits := totals(t, e), count(t, e, `SELECT count(*) FROM audit_logs`)

	for _, tk := range []string{token, off, token} {
		testutil.AssertProblem(t, verify(e, tk), http.StatusConflict, "CONFLICT")
	}
	assert.Equal(t, before, totals(t, e))
	assert.Equal(t, audits, count(t, e, `SELECT count(*) FROM audit_logs`))
	assert.Zero(t, count(t, e, `SELECT count(*) FROM signup_requests WHERE org_id IS NOT NULL`))
}

// Dua verifikasi bersamaan atas token yang sama: keduanya ditahan di kunci baris lalu dilepas sekaligus.
func TestVerify_Concurrent(t *testing.T) {
	e := newEnv(t)
	token := signupToken(t, e, "masjid-baru", "budi@contoh.test")
	before := totals(t, e)

	ctx := context.Background()
	tx, err := e.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = tx.Exec(ctx, `SELECT 1 FROM signup_requests FOR UPDATE`)
	require.NoError(t, err)

	res := make([]*testutil.Response, 2)
	var wg sync.WaitGroup
	for i := range res {
		wg.Add(1)
		go func() {
			defer wg.Done()
			res[i] = verify(e, token)
		}()
	}
	time.Sleep(500 * time.Millisecond)
	require.NoError(t, tx.Rollback(ctx))
	wg.Wait()

	if res[0].Code != http.StatusOK {
		res[0], res[1] = res[1], res[0]
	}
	ok(t, res[0])
	assertInvalidLink(t, res[1])
	assert.Equal(t, [2]int{before[0] + 1, before[1] + 1}, totals(t, e))
}

func TestVerify_RateLimit(t *testing.T) {
	e := newEnv(t)
	for range 20 {
		assertInvalidLink(t, verify(e, "token-ngawur"))
	}
	testutil.AssertProblem(t, verify(e, "token-ngawur"), http.StatusTooManyRequests, "RATE_LIMITED")
}

func TestCleanupJob(t *testing.T) {
	e := newEnv(t)
	insert := func(slug, extraCols, extraVals string) {
		exec(t, e, `INSERT INTO signup_requests (org_name, org_kind, slug, full_name, email, password_hash, token_hash`+extraCols+`)
			VALUES ('X', 'umum', '`+slug+`', 'X', 'x@contoh.test', 'hash-`+slug+`', '`+slug+`'`+extraVals+`)`)
	}
	const old, fresh = `now() - interval '25 hours'`, `now() - interval '1 hour'`
	const past, future = `now() - interval '1 minute'`, `now() + interval '1 hour'`
	const cols = `, created_at, expires_at`
	insert("lama-kedaluwarsa", cols, `, `+old+`, `+past)
	insert("lama-diganti", cols+`, deleted_at`, `, `+old+`, `+past+`, now()`)
	insert("lama-terverifikasi", cols+`, org_id`, `, `+old+`, `+past+`, '`+e.OrgID.String()+`'`)
	insert("baru-kedaluwarsa", cols, `, `+fresh+`, `+past)
	insert("baru-gagal", cols+`, deleted_at`, `, `+fresh+`, `+future+`, now()`)
	insert("masih-berlaku", cols, `, `+fresh+`, `+future)

	job := signup.CleanupJob(e.Deps)
	assert.Equal(t, "signup.cleanup", job.Name)
	assert.Positive(t, job.Every)
	require.NoError(t, job.Run(context.Background(), time.Now()))
	require.NoError(t, job.Run(context.Background(), time.Now()), "idempoten")

	row := func(slug string) (deleted bool, hash string) {
		require.NoError(t, e.Pool.QueryRow(context.Background(),
			`SELECT deleted_at IS NOT NULL, password_hash FROM signup_requests WHERE slug = $1`, slug).Scan(&deleted, &hash))
		return deleted, hash
	}
	for slug, want := range map[string]struct {
		deleted bool
		hash    string
	}{
		"lama-kedaluwarsa":   {true, ""},
		"lama-diganti":       {true, ""},
		"lama-terverifikasi": {false, ""},
		// Masih di dalam jendela 24 jam: barisnya tetap ada untuk hitungan batas, hash-nya belum dibuang.
		"baru-kedaluwarsa": {true, "hash-baru-kedaluwarsa"},
		"baru-gagal":       {true, "hash-baru-gagal"},
		"masih-berlaku":    {false, "hash-masih-berlaku"},
	} {
		deleted, hash := row(slug)
		assert.Equal(t, want.deleted, deleted, slug)
		assert.Equal(t, want.hash, hash, slug)
	}
	assert.Equal(t, 6, count(t, e, `SELECT count(*) FROM signup_requests`), "tidak ada baris yang hilang dari hitungan batas")
}
