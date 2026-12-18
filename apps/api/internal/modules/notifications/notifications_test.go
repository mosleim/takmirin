package notifications_test

import (
	"context"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

type notifList struct {
	Data []struct {
		ID     string  `json:"id"`
		Title  string  `json:"title"`
		ReadAt *string `json:"read_at"`
	} `json:"data"`
	Meta struct{ Page, Limit, Total int }
}

func seed(t *testing.T, env *testutil.Env, org, user uuid.UUID, n int, prefix string) {
	t.Helper()
	for i := 0; i < n; i++ {
		_, err := env.Pool.Exec(context.Background(), `INSERT INTO notifications (org_id, user_id, type, title, created_at) VALUES ($1,$2,'tes',$3, now() - make_interval(secs => $4))`,
			org, user, fmt.Sprintf("%s %d", prefix, i), float64(100-i))
		require.NoError(t, err)
	}
}

func count(t *testing.T, env *testutil.Env, q string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), q, args...).Scan(&n))
	return n
}

func TestListReadAndIsolation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	me, meU := env.LoginAs("anggota")
	other := env.CreateUser("anggota")
	orgB := env.CreateOrg("org-b", "masjid")
	foreign := env.CreateUserIn(orgB, "anggota")
	seed(t, env, env.OrgID, meU.ID, 5, "Milik saya")
	seed(t, env, env.OrgID, other.ID, 2, "Milik lain")
	seed(t, env, orgB, foreign.ID, 2, "Org B")

	testutil.AssertProblem(t, env.NewClient().GET("/notifications"), 401, "UNAUTHENTICATED")

	var l notifList
	r := me.GET("/notifications?limit=3")
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &l)
	require.Equal(t, 5, l.Meta.Total)
	require.Len(t, l.Data, 3)
	require.Equal(t, "Milik saya 4", l.Data[0].Title) // terbaru dulu
	require.NotContains(t, r.Body.String(), "Milik lain")
	r = me.GET("/notifications?limit=3&page=2")
	r.JSON(t, &l)
	require.Len(t, l.Data, 2)

	// tandai satu dibaca; milik orang lain / org lain -> 404
	var all notifList
	me.GET("/notifications").JSON(t, &all)
	first := all.Data[0].ID
	r = me.POST("/notifications/"+first+"/read", nil)
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Contains(t, r.Body.String(), `"read_at":"`)
	var otherID, foreignID string
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT id FROM notifications WHERE user_id=$1 LIMIT 1`, other.ID).Scan(&otherID))
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT id FROM notifications WHERE user_id=$1 LIMIT 1`, foreign.ID).Scan(&foreignID))
	testutil.AssertProblem(t, me.POST("/notifications/"+otherID+"/read", nil), 404, "NOT_FOUND")
	testutil.AssertProblem(t, me.POST("/notifications/"+foreignID+"/read", nil), 404, "NOT_FOUND")
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM notifications WHERE user_id=$1 AND read_at IS NOT NULL`, other.ID))
	// idempoten: baca ulang tidak mengubah read_at
	var t1, t2 string
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT read_at::text FROM notifications WHERE id=$1`, first).Scan(&t1))
	require.Equal(t, 200, me.POST("/notifications/"+first+"/read", nil).Code)
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT read_at::text FROM notifications WHERE id=$1`, first).Scan(&t2))
	require.Equal(t, t1, t2)

	r = me.GET("/notifications?unread_only=true")
	r.JSON(t, &l)
	require.Equal(t, 4, l.Meta.Total)

	r = me.POST("/notifications/read-all", nil)
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Contains(t, r.Body.String(), `"updated":4`)
	require.Contains(t, me.POST("/notifications/read-all", nil).Body.String(), `"updated":0`)
	require.Equal(t, 2, count(t, env, `SELECT count(*) FROM notifications WHERE user_id=$1 AND read_at IS NULL`, other.ID))
	require.Equal(t, 2, count(t, env, `SELECT count(*) FROM notifications WHERE user_id=$1 AND read_at IS NULL`, foreign.ID))
}

func TestPushSubscriptionLifecycle(t *testing.T) {
	env := testutil.NewTestEnv(t)
	me, meU := env.LoginAs("anggota")
	other, _ := env.LoginAs("sekretaris")
	anon := env.NewClient()

	testutil.AssertProblem(t, anon.GET("/push/public-key"), 401, "UNAUTHENTICATED")
	r := me.GET("/push/public-key")
	require.Equal(t, 200, r.Code, r.Body.String())
	var key struct {
		Data struct {
			PublicKey string `json:"public_key"`
		}
	}
	r.JSON(t, &key)
	require.NotEmpty(t, key.Data.PublicKey)

	sub := func(ep string) map[string]any {
		return map[string]any{"endpoint": ep, "keys": map[string]any{"p256dh": "BPk", "auth": "au"}, "user_agent": "UA"}
	}
	ep := "https://push.example.test/abc"
	testutil.AssertProblem(t, me.POST("/push/subscriptions", sub("http://push.example.test/abc")), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, me.POST("/push/subscriptions", sub("bukan-url")), 422, "VALIDATION_ERROR")
	r = me.POST("/push/subscriptions", sub(ep))
	require.Equal(t, 201, r.Code, r.Body.String())
	require.Equal(t, 201, me.POST("/push/subscriptions", sub(ep)).Code) // upsert per endpoint
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM push_subscriptions WHERE endpoint=$1 AND user_id=$2 AND deleted_at IS NULL`, ep, meU.ID))
	require.Equal(t, 2, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='push_subscription' AND action='create'`))

	// user lain tidak dapat menghapus langganan orang lain; endpoint tak dikenal diabaikan
	require.Equal(t, 204, other.Do("DELETE", "/push/subscriptions", map[string]any{"endpoint": ep}).Code)
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM push_subscriptions WHERE endpoint=$1 AND deleted_at IS NULL`, ep))

	require.Equal(t, 204, me.Do("DELETE", "/push/subscriptions", map[string]any{"endpoint": ep}).Code)
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM push_subscriptions WHERE endpoint=$1 AND deleted_at IS NULL`, ep))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='push_subscription' AND action='delete'`))
	// berlangganan ulang menghidupkan kembali baris yang sama
	require.Equal(t, 201, me.POST("/push/subscriptions", sub(ep)).Code)
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM push_subscriptions WHERE endpoint=$1 AND deleted_at IS NULL`, ep))
}
