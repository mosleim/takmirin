package auth_test

import (
	"context"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/config"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/mail"
	"github.com/takmirin/api/internal/platform/testutil"
)

const (
	msgBadResetLink = "Tautan tidak berlaku"
	newPassword     = "sandi-baru-rahasia"
	hostA           = "al-hikmah.induk.test"
	hostB           = "org-b.induk.test"
)

var resetRe = regexp.MustCompile(`(https?://[^\s"/]+)/atur-sandi\?token=([A-Za-z0-9_-]+)`)

func multiEnv(t *testing.T) *testutil.Env {
	return testutil.NewTestEnv(t, testutil.WithBaseDomain("induk.test"), testutil.WithMail(),
		func(c *config.Config) { c.PublicBaseURL = "https://induk.test" })
}

func hostClient(e *testutil.Env, host, ip string) *testutil.Client {
	c := e.NewClient()
	c.Host, c.IP = host, ip
	return c
}

// singleEnv: mode satu domain dengan email.
func singleEnv(t *testing.T) *testutil.Env {
	return testutil.NewTestEnv(t, testutil.WithMail(), func(c *config.Config) { c.PublicBaseURL = "https://takmir.test/" })
}

func forgot(e *testutil.Env, host, ip, email string) *testutil.Response {
	return hostClient(e, host, ip).POST("/auth/forgot-password", map[string]any{"email": email})
}

func reset(e *testutil.Env, host, token, password string) *testutil.Response {
	return hostClient(e, host, "192.0.2.50").POST("/auth/reset-password", map[string]any{"token": token, "password": password})
}

// resetToken meminta tautan untuk email lalu mengambil token dari email terakhir.
func resetToken(t *testing.T, e *testutil.Env, host, email string) string {
	t.Helper()
	before := len(e.Mail.Sent)
	require.Equal(t, http.StatusOK, forgot(e, host, "192.0.2.1", email).Code)
	e.Deps.Mail.Wait()
	require.Len(t, e.Mail.Sent, before+1)
	found := resetRe.FindStringSubmatch(e.Mail.Sent[before].Text)
	require.Len(t, found, 3, e.Mail.Sent[before].Text)
	return found[2]
}

func assertBadResetLink(t *testing.T, resp *testutil.Response) {
	t.Helper()
	testutil.AssertProblem(t, resp, http.StatusConflict, "INVALID_STATE")
	assert.Contains(t, resp.Body.String(), msgBadResetLink)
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

func loginCode(e *testutil.Env, host, email, password string) int {
	return hostClient(e, host, "192.0.2.77").POST("/auth/login", map[string]string{"email": email, "password": password}).Code
}

func TestAuthConfig(t *testing.T) {
	for _, tc := range []struct {
		opts []testutil.Option
		on   bool
	}{{nil, false}, {[]testutil.Option{testutil.WithMail()}, true}} {
		e := testutil.NewTestEnv(t, tc.opts...)
		resp := e.NewClient().GET("/auth/config")
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		assert.JSONEq(t, fmt.Sprintf(`{"data":{"password_reset":%t}}`, tc.on), resp.Body.String())
	}
}

func TestPasswordReset_DisabledWithoutMail(t *testing.T) {
	e := testutil.NewTestEnv(t)
	u := e.CreateUser("sekretaris")
	for path, body := range map[string]map[string]any{
		"/auth/forgot-password": {"email": u.Email},
		"/auth/reset-password":  {"token": "apa-saja", "password": newPassword},
	} {
		testutil.AssertProblem(t, e.NewClient().POST(path, body), http.StatusNotFound, "NOT_FOUND")
		// 404 juga untuk isian rusak: tidak ada validasi sebelum gerbang fitur.
		testutil.AssertProblem(t, e.NewClient().POST(path, map[string]any{}), http.StatusNotFound, "NOT_FOUND")
	}
}

func TestForgotPassword_SameResponseMailOnlyRegistered(t *testing.T) {
	e := multiEnv(t)
	u := e.CreateUser("sekretaris")
	unknown := forgot(e, hostA, "192.0.2.1", "tidak-ada@test.local")
	known := forgot(e, hostA, "192.0.2.1", "  "+strings.ToUpper(u.Email))
	require.Equal(t, http.StatusOK, known.Code, known.Body.String())
	assert.Equal(t, unknown.Code, known.Code)
	assert.Equal(t, unknown.Body.String(), known.Body.String())
	assert.Equal(t, unknown.Header().Get("Content-Type"), known.Header().Get("Content-Type"))

	e.Deps.Mail.Wait()
	require.Len(t, e.Mail.Sent, 1)
	m := e.Mail.Sent[0]
	assert.Equal(t, u.Email, m.To)
	found := resetRe.FindStringSubmatch(m.Text)
	require.Len(t, found, 3, m.Text)
	assert.Equal(t, "https://"+hostA, found[1])
	assert.Contains(t, m.HTML, found[0])
	assert.Contains(t, m.Text, "1 jam")
	var hash string
	var ttl float64
	require.NoError(t, e.Pool.QueryRow(context.Background(),
		`SELECT token_hash, extract(epoch FROM expires_at - created_at) FROM password_reset_tokens`).Scan(&hash, &ttl))
	assert.Equal(t, auth.HashToken(found[2]), hash, "hanya hash token yang tersimpan")
	assert.InDelta(t, 3600, ttl, 60)
	assert.Equal(t, 1, count(t, e, `SELECT count(*) FROM audit_logs WHERE org_id = $1 AND entity_type = 'user' AND entity_id = $2
		AND actor_user_id IS NULL`, e.OrgID, u.ID))
}

// blockingSender menahan setiap kiriman sampai release ditutup.
type blockingSender struct{ release chan struct{} }

func (b blockingSender) Send(context.Context, mail.Message) error { <-b.release; return nil }

// Jawaban tidak boleh menunggu apa pun yang hanya terjadi untuk email terdaftar (tulis DB, kirim email).
func TestForgotPassword_DoesNotWaitForAccountWork(t *testing.T) {
	e := singleEnv(t)
	u := e.CreateUser("sekretaris")
	release := make(chan struct{})
	e.Deps.Mail.Sender = blockingSender{release}

	ctx := context.Background()
	tx, err := e.Pool.Begin(ctx)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `SELECT id FROM users WHERE id = $1 FOR UPDATE`, u.ID)
	require.NoError(t, err)

	done := make(chan int, 1)
	go func() { done <- forgot(e, "", "192.0.2.1", u.Email).Code }()
	select {
	case code := <-done:
		assert.Equal(t, http.StatusOK, code)
	case <-time.After(5 * time.Second):
		t.Error("respons menunggu pekerjaan akun")
	}
	require.NoError(t, tx.Rollback(ctx))
	close(release)
	e.Deps.Mail.Wait()
}

func TestForgotPassword_SingleDomainIgnoresHost(t *testing.T) {
	e := singleEnv(t)
	u := e.CreateUser("sekretaris")
	c := hostClient(e, "jahat.test", "192.0.2.1")
	c.Header.Set("X-Forwarded-Host", "jahat.test")
	require.Equal(t, http.StatusOK, c.POST("/auth/forgot-password", map[string]any{"email": u.Email}).Code)
	e.Deps.Mail.Wait()
	require.Len(t, e.Mail.Sent, 1)
	found := resetRe.FindStringSubmatch(e.Mail.Sent[0].Text)
	require.Len(t, found, 3)
	assert.Equal(t, "https://takmir.test", found[1])
	assert.NotContains(t, e.Mail.Sent[0].Text+e.Mail.Sent[0].HTML, "jahat")
}

func TestResetPassword(t *testing.T) {
	e := multiEnv(t)
	u := e.CreateUser("sekretaris")
	session := hostClient(e, hostA, "192.0.2.9")
	session.Login(u.Email, u.Password)
	token := resetToken(t, e, hostA, u.Email)

	testutil.AssertProblem(t, reset(e, hostA, token, "pendek-12ab"), http.StatusUnprocessableEntity, "VALIDATION_ERROR")

	resp := reset(e, hostA, token, newPassword)
	require.Equal(t, http.StatusNoContent, resp.Code, resp.Body.String())

	assert.Equal(t, http.StatusUnauthorized, loginCode(e, hostA, u.Email, u.Password))
	assert.Equal(t, http.StatusOK, loginCode(e, hostA, u.Email, newPassword))
	assert.Equal(t, http.StatusUnauthorized, session.POST("/auth/refresh", nil).Code)
	assert.Equal(t, 1, count(t, e, `SELECT count(*) FROM audit_logs WHERE org_id = $1 AND action = 'update' AND entity_id = $2
		AND actor_user_id = $2 AND summary = 'Mengatur ulang kata sandi lewat email'`, e.OrgID, u.ID))

	assertBadResetLink(t, reset(e, hostA, token, "sandi-ketiga-rahasia"))
	assert.Equal(t, http.StatusOK, loginCode(e, hostA, u.Email, newPassword))
}

func TestResetPassword_InvalidLinks(t *testing.T) {
	e := multiEnv(t)
	e.CreateOrg("org-b")
	u := e.CreateUser("sekretaris")

	assertBadResetLink(t, reset(e, hostA, "asal-saja", newPassword))

	old := resetToken(t, e, hostA, u.Email)
	latest := resetToken(t, e, hostA, u.Email)
	assertBadResetLink(t, reset(e, hostA, old, newPassword))
	assertBadResetLink(t, reset(e, hostB, latest, newPassword))

	exec(t, e, `UPDATE password_reset_tokens SET expires_at = now() - interval '1 second' WHERE deleted_at IS NULL`)
	assertBadResetLink(t, reset(e, hostA, latest, newPassword))
	assert.Equal(t, http.StatusOK, loginCode(e, hostA, u.Email, u.Password), "sandi tidak berubah")
}

// Sandi diganti lewat jalur lain: tautan yang masih beredar mati.
func TestResetPassword_DiesWhenPasswordChangedElsewhere(t *testing.T) {
	e := multiEnv(t)
	admin := e.CreateUser("super_admin")
	u := e.CreateUser("sekretaris")

	token := resetToken(t, e, hostA, u.Email)
	c := hostClient(e, hostA, "192.0.2.9")
	c.Login(u.Email, u.Password)
	require.Equal(t, http.StatusNoContent, c.POST("/auth/change-password",
		map[string]any{"current_password": u.Password, "new_password": "sandi-diganti-sendiri"}).Code)
	assertBadResetLink(t, reset(e, hostA, token, newPassword))

	token = resetToken(t, e, hostA, u.Email)
	a := hostClient(e, hostA, "192.0.2.10")
	a.Login(admin.Email, admin.Password)
	resp := a.POST("/users/"+u.ID.String()+"/reset-password", nil)
	require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
	assertBadResetLink(t, reset(e, hostA, token, newPassword))
}

func TestPasswordReset_DisabledUserAndOrg(t *testing.T) {
	e := multiEnv(t)
	u := e.CreateUser("sekretaris")
	token := resetToken(t, e, hostA, u.Email)
	exec(t, e, `UPDATE users SET is_active = false WHERE id = $1`, u.ID)

	require.Equal(t, http.StatusOK, forgot(e, hostA, "192.0.2.1", u.Email).Code)
	e.Deps.Mail.Wait()
	assert.Len(t, e.Mail.Sent, 1, "pengguna nonaktif tidak dikirimi")
	assertBadResetLink(t, reset(e, hostA, token, newPassword))

	exec(t, e, `UPDATE users SET is_active = true WHERE id = $1`, u.ID)
	exec(t, e, `UPDATE organizations SET deleted_at = now() WHERE id = $1`, e.OrgID)
	testutil.AssertProblem(t, forgot(e, hostA, "192.0.2.1", u.Email), http.StatusNotFound, "ORG_NOT_FOUND")
	testutil.AssertProblem(t, reset(e, hostA, token, newPassword), http.StatusNotFound, "ORG_NOT_FOUND")
	e.Deps.Mail.Wait()
	assert.Len(t, e.Mail.Sent, 1)
}

func TestPasswordReset_DisabledDefaultOrg(t *testing.T) {
	e := singleEnv(t)
	u := e.CreateUser("sekretaris")
	token := resetToken(t, e, "", u.Email)
	exec(t, e, `UPDATE organizations SET deleted_at = now() WHERE id = $1`, e.OrgID)
	require.Equal(t, http.StatusOK, forgot(e, "", "192.0.2.1", u.Email).Code)
	e.Deps.Mail.Wait()
	assert.Len(t, e.Mail.Sent, 1)
	assertBadResetLink(t, reset(e, "", token, newPassword))
}

func TestForgotPassword_Limits(t *testing.T) {
	e := singleEnv(t)
	u := e.CreateUser("sekretaris")
	for i := range 4 {
		resp := forgot(e, "", fmt.Sprintf("198.51.100.%d", i+1), u.Email)
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		e.Deps.Mail.Wait()
	}
	assert.Len(t, e.Mail.Sent, 3, "maksimal 3 email per alamat per jam")
	exec(t, e, `UPDATE password_reset_tokens SET created_at = created_at - interval '61 minutes'`)
	resetToken(t, e, "", u.Email)

	// Per IP (IPv6 dihitung per /64).
	for i := range 10 {
		require.Equal(t, http.StatusOK, forgot(e, "", fmt.Sprintf("[2001:db8::%x]", i+1), "x@test.local").Code)
	}
	testutil.AssertProblem(t, forgot(e, "", "[2001:db8::ff]", "x@test.local"), http.StatusTooManyRequests, "RATE_LIMITED")
	require.Equal(t, http.StatusOK, forgot(e, "", "[2001:db8:1::1]", "x@test.local").Code)
	e.Deps.Mail.Wait()
}

func TestForgotPassword_ConcurrentKeepsOneLink(t *testing.T) {
	e := singleEnv(t)
	u := e.CreateUser("sekretaris")
	var wg sync.WaitGroup
	for i := range 6 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			assert.Equal(t, http.StatusOK, forgot(e, "", fmt.Sprintf("198.51.100.%d", i+1), u.Email).Code)
		}()
	}
	wg.Wait()
	e.Deps.Mail.Wait()
	assert.Len(t, e.Mail.Sent, 3)
	assert.Equal(t, 1, count(t, e, `SELECT count(*) FROM password_reset_tokens WHERE deleted_at IS NULL`))
}

func TestResetPassword_ConcurrentUseSucceedsOnce(t *testing.T) {
	e := multiEnv(t)
	u := e.CreateUser("sekretaris")
	token := resetToken(t, e, hostA, u.Email)
	codes := make([]int, 6)
	var wg sync.WaitGroup
	for i := range codes {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i] = reset(e, hostA, token, fmt.Sprintf("sandi-paralel-%d", i)).Code
		}()
	}
	wg.Wait()
	winner := -1
	for i, code := range codes {
		if code == http.StatusNoContent {
			require.Equal(t, -1, winner, "hanya satu yang berhasil: %v", codes)
			winner = i
		} else {
			assert.Equal(t, http.StatusConflict, code, "%v", codes)
		}
	}
	require.NotEqual(t, -1, winner, "%v", codes)
	assert.Equal(t, http.StatusOK, loginCode(e, hostA, u.Email, fmt.Sprintf("sandi-paralel-%d", winner)))
	assert.Equal(t, 1, count(t, e, `SELECT count(*) FROM audit_logs WHERE summary = 'Mengatur ulang kata sandi lewat email'`))
}

// Nama organisasi dan nama pengguna ditulis oleh penyewa: tidak boleh ikut ke email dari domain pengelola.
func TestForgotPassword_MailHasNoTenantText(t *testing.T) {
	e := multiEnv(t)
	u := e.CreateUser("sekretaris")
	const evil = "Akun diblokir\nBuka https://jahat.test/masuk"
	exec(t, e, `UPDATE users SET full_name = $2 WHERE id = $1`, u.ID, evil+" nama-orang")
	exec(t, e, `UPDATE organizations SET name = $2, short_name = 'JAHAT' WHERE id = $1`, e.OrgID, evil+" nama-organisasi")

	resetToken(t, e, hostA, u.Email)
	m := e.Mail.Sent[0]
	for _, part := range []string{m.Subject, m.Text, m.HTML} {
		for _, bad := range []string{"jahat", "JAHAT", "diblokir", "nama-orang", "nama-organisasi"} {
			assert.NotContains(t, part, bad)
		}
	}
	// Organisasi dikenali hanya lewat alamatnya.
	assert.Contains(t, m.Text, "Alamat: https://"+hostA+"\n")
	assert.Contains(t, m.HTML, "Alamat: https://"+hostA)
}

// Jatah dihitung per (organisasi, alamat): organisasi lain tidak bisa menghabiskannya (memblokir pemulihan
// sandi korban), dan akun yang dibuat ulang di organisasi yang sama tidak menambahnya.
func TestForgotPassword_LimitPerOrgAndEmail(t *testing.T) {
	e := multiEnv(t)
	orgB := e.CreateOrg("org-b")
	u := e.CreateUser("sekretaris")
	other := e.CreateUserIn(orgB, "sekretaris")
	exec(t, e, `UPDATE users SET email = $2 WHERE id = $1`, other.ID, u.Email)

	ask := func(host string, i int) {
		require.Equal(t, http.StatusOK, forgot(e, host, fmt.Sprintf("198.51.100.%d", i), u.Email).Code)
		e.Deps.Mail.Wait()
	}
	for i := range 4 {
		ask(hostB, i+1)
	}
	assert.Len(t, e.Mail.Sent, 3)
	for i := range 4 {
		ask(hostA, i+5)
	}
	assert.Len(t, e.Mail.Sent, 6, "permintaan di organisasi lain tidak memakai jatah organisasi ini")

	exec(t, e, `UPDATE users SET deleted_at = now() WHERE id = $1`, u.ID)
	_, err := e.Pool.Exec(context.Background(), `INSERT INTO users (org_id, email, password_hash, full_name, role)
		VALUES ($1, $2, 'x', 'Baru', 'sekretaris')`, e.OrgID, u.Email)
	require.NoError(t, err)
	ask(hostA, 9)
	assert.Len(t, e.Mail.Sent, 6, "akun yang dibuat ulang tidak mendapat jatah baru")
}

// seedResets menambah n baris token lama (sudah digantikan) milik organisasi user.
func seedResets(t *testing.T, e *testutil.Env, userID any, n int) {
	t.Helper()
	exec(t, e, `INSERT INTO password_reset_tokens (org_id, user_id, email, token_hash, expires_at, created_at, deleted_at)
		SELECT u.org_id, u.id, 'lain@test.local', 'seed-' || u.id || '-' || i, now(), now() - interval '2 hours', now()
		FROM users u, generate_series(1, $2::int) i WHERE u.id = $1`, userID, n)
}

// Satu organisasi tidak boleh menghabiskan kuota email bersama: 30 per 24 jam.
func TestForgotPassword_OrgDailyLimit(t *testing.T) {
	e := multiEnv(t)
	orgB := e.CreateOrg("org-b")
	u1, u2 := e.CreateUser("sekretaris"), e.CreateUser("bendahara")
	other := e.CreateUserIn(orgB, "sekretaris")
	seedResets(t, e, u1.ID, 29)

	ask := func(host, email string, i int) *testutil.Response {
		resp := forgot(e, host, fmt.Sprintf("198.51.100.%d", i), email)
		e.Deps.Mail.Wait()
		return resp
	}
	sent := ask(hostA, u1.Email, 1)
	assert.Len(t, e.Mail.Sent, 1)
	capped := ask(hostA, u2.Email, 2)
	assert.Len(t, e.Mail.Sent, 1, "batas harian organisasi")
	assert.Equal(t, sent.Code, capped.Code)
	assert.Equal(t, sent.Body.String(), capped.Body.String())

	ask(hostB, other.Email, 3)
	assert.Len(t, e.Mail.Sent, 2, "organisasi lain tidak terpengaruh")

	exec(t, e, `UPDATE password_reset_tokens SET created_at = created_at - interval '23 hours' WHERE email = 'lain@test.local'`)
	ask(hostA, u2.Email, 4)
	assert.Len(t, e.Mail.Sent, 3, "jendela bergulir 24 jam")
}

func TestForgotPassword_ConcurrentKeepsOrgDailyLimit(t *testing.T) {
	e := multiEnv(t)
	var emails []string
	for range 6 {
		emails = append(emails, e.CreateUser("sekretaris").Email)
	}
	seedResets(t, e, e.CreateUser("bendahara").ID, 28)
	// Tahan penulisan token sampai semua permintaan berjalan, agar benar-benar bersamaan.
	ctx := context.Background()
	tx, err := e.Pool.Begin(ctx)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `LOCK TABLE password_reset_tokens IN SHARE ROW EXCLUSIVE MODE`)
	require.NoError(t, err)
	for i, email := range emails {
		require.Equal(t, http.StatusOK, forgot(e, hostA, fmt.Sprintf("198.51.100.%d", i+1), email).Code)
	}
	time.Sleep(500 * time.Millisecond)
	require.NoError(t, tx.Rollback(ctx))
	e.Deps.Mail.Wait()
	assert.Len(t, e.Mail.Sent, 2)
}

func TestResetPassword_DiesWhenAccountChangedByAdmin(t *testing.T) {
	for name, act := range map[string]func(admin *testutil.Client, id string) *testutil.Response{
		"dinonaktifkan lalu diaktifkan": func(a *testutil.Client, id string) *testutil.Response {
			resp := a.PATCH("/users/"+id, map[string]any{"is_active": false})
			if resp.Code != http.StatusOK {
				return resp
			}
			return a.PATCH("/users/"+id, map[string]any{"is_active": true})
		},
		"peran diubah": func(a *testutil.Client, id string) *testutil.Response {
			return a.PATCH("/users/"+id, map[string]any{"role": "bendahara"})
		},
		"dihapus": func(a *testutil.Client, id string) *testutil.Response { return a.DELETE("/users/" + id) },
	} {
		t.Run(name, func(t *testing.T) {
			e := multiEnv(t)
			admin := e.CreateUser("super_admin")
			u := e.CreateUser("sekretaris")
			token := resetToken(t, e, hostA, u.Email)
			a := hostClient(e, hostA, "192.0.2.10")
			a.Login(admin.Email, admin.Password)

			resp := act(a, u.ID.String())
			require.Less(t, resp.Code, 300, resp.Body.String())
			assert.Equal(t, 0, count(t, e, `SELECT count(*) FROM password_reset_tokens WHERE deleted_at IS NULL`))
			assertBadResetLink(t, reset(e, hostA, token, newPassword))
		})
	}
}
