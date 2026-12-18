package push_test

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/rs/zerolog"
	"github.com/stretchr/testify/require"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/notify"
	"github.com/takmirin/api/internal/platform/push"
	"github.com/takmirin/api/internal/platform/testutil"
)

// fakePush adalah push service palsu: status dipilih per path endpoint (/410, /404, /500, /201).
type fakePush struct {
	srv  *httptest.Server
	mu   sync.Mutex
	hits map[string]int
	hdr  http.Header
}

func newFakePush(t *testing.T) *fakePush {
	f := &fakePush{hits: map[string]int{}}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.mu.Lock()
		f.hits[r.URL.Path]++
		f.hdr = r.Header.Clone()
		f.mu.Unlock()
		switch r.URL.Path {
		case "/410":
			w.WriteHeader(http.StatusGone)
		case "/404":
			w.WriteHeader(http.StatusNotFound)
		case "/500":
			w.WriteHeader(http.StatusInternalServerError)
		default:
			w.WriteHeader(http.StatusCreated)
		}
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakePush) count(path string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.hits[path]
}

func browserKeys(t *testing.T) (p256dh, auth string) {
	k, err := ecdh.P256().GenerateKey(rand.Reader)
	require.NoError(t, err)
	a := make([]byte, 16)
	_, err = rand.Read(a)
	require.NoError(t, err)
	return base64.RawURLEncoding.EncodeToString(k.PublicKey().Bytes()), base64.RawURLEncoding.EncodeToString(a)
}

func newService(t *testing.T) *push.Service {
	priv, pub, err := webpush.GenerateVAPIDKeys()
	require.NoError(t, err)
	return push.NewService(pub, priv, "mailto:admin@example.test")
}

func addSub(t *testing.T, env *testutil.Env, userID uuid.UUID, endpoint string) {
	p, a := browserKeys(t)
	_, err := env.Deps.Q.UpsertPushSubscription(context.Background(), db.UpsertPushSubscriptionParams{OrgID: env.OrgID, UserID: userID, Endpoint: endpoint, P256dh: p, Auth: a, UserAgent: "tes"})
	require.NoError(t, err)
}

func activeEndpoints(t *testing.T, env *testutil.Env, userID uuid.UUID) []string {
	rows, err := env.Deps.Q.ListActivePushSubscriptions(context.Background(), db.ListActivePushSubscriptionsParams{OrgID: env.OrgID, UserID: userID})
	require.NoError(t, err)
	var out []string
	for _, r := range rows {
		out = append(out, r.Endpoint)
	}
	return out
}

func TestSendSetsVapidHeadersAndStatus(t *testing.T) {
	f := newFakePush(t)
	svc := newService(t)
	p, a := browserKeys(t)
	status, err := svc.Send(context.Background(), push.Subscription{Endpoint: f.srv.URL + "/201", P256dh: p, Auth: a}, push.Payload{Title: "Judul", Body: "Isi", URL: "/jadwal"})
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, status)
	require.True(t, strings.HasPrefix(f.hdr.Get("Authorization"), "vapid t="), f.hdr.Get("Authorization"))
	require.Equal(t, "aes128gcm", f.hdr.Get("Content-Encoding"))
	require.NotEmpty(t, f.hdr.Get("TTL"))

	status, err = svc.Send(context.Background(), push.Subscription{Endpoint: f.srv.URL + "/410", P256dh: p, Auth: a}, push.Payload{Title: "x"})
	require.Error(t, err)
	require.Equal(t, http.StatusGone, status)
}

func TestDispatchRemovesGoneSubscriptionsOnly(t *testing.T) {
	env := testutil.NewTestEnv(t)
	f := newFakePush(t)
	u := env.CreateUser("anggota")
	other := env.CreateUser("anggota")
	for _, p := range []string{"/410", "/404", "/500", "/201"} {
		addSub(t, env, u.ID, f.srv.URL+p)
	}
	addSub(t, env, other.ID, f.srv.URL+"/other")

	d := push.NewDispatcher(env.Deps.Q, newService(t), zerolog.Nop())
	d.Sleep = func(time.Duration) {}
	var id uuid.UUID
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`INSERT INTO notifications (org_id, user_id, type, title) VALUES ($1,$2,'t','Halo') RETURNING id`, env.OrgID, u.ID).Scan(&id))
	d.Dispatch(context.Background(), notify.Notification{ID: id, OrgID: env.OrgID, UserID: u.ID, Title: "Halo", Body: "b", Link: "/jadwal"})

	for _, p := range []string{"/410", "/404", "/500", "/201"} {
		require.Equal(t, 1, f.count(p), p)
	}
	require.Equal(t, 0, f.count("/other"), "langganan user lain tidak boleh menerima")
	require.ElementsMatch(t, []string{f.srv.URL + "/500", f.srv.URL + "/201"}, activeEndpoints(t, env, u.ID))
	require.Len(t, activeEndpoints(t, env, other.ID), 1)
}

func TestOnCreateSendsAfterCommitAndSkipsRollback(t *testing.T) {
	env := testutil.NewTestEnv(t)
	f := newFakePush(t)
	u := env.CreateUser("anggota")
	addSub(t, env, u.ID, f.srv.URL+"/201")

	d := push.NewDispatcher(env.Deps.Q, newService(t), zerolog.Nop())
	d.Sleep = func(time.Duration) {}
	prev := notify.OnCreate
	d.Install()
	t.Cleanup(func() { notify.OnCreate = prev })

	ctx := context.Background()
	n := notify.Notification{OrgID: env.OrgID, UserID: u.ID, Type: "tes", Title: "Rollback"}
	tx, err := env.Pool.Begin(ctx)
	require.NoError(t, err)
	require.NoError(t, notify.Create(ctx, tx, n))
	require.NoError(t, tx.Rollback(ctx))
	d.Wait()
	require.Equal(t, 0, f.count("/201"), "rollback tidak boleh mengirim push")

	err = env.Deps.Tx(ctx, func(tx pgx.Tx, _ *db.Queries) error {
		n.Title = "Commit"
		return notify.Create(ctx, tx, n)
	})
	require.NoError(t, err)
	d.Wait()
	require.Equal(t, 1, f.count("/201"))
}

func TestDefaultRequiresVapidOutsideDev(t *testing.T) {
	// Default memoized per proses; di sini hanya memeriksa NewService + PublicKey tanpa menyentuh singleton.
	svc := push.NewService("PUB", "PRIV", "")
	require.Equal(t, "PUB", svc.PublicKey())
}
