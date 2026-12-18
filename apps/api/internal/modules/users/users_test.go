package users_test

import (
	"context"
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

type userBody struct {
	Data struct {
		ID       string `json:"id"`
		FullName string `json:"full_name"`
		Role     string `json:"role"`
		IsActive bool   `json:"is_active"`
	} `json:"data"`
}

func TestUsersCRUDAndGuards(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, adminU := env.LoginAs("super_admin")

	resp := admin.POST("/users", map[string]any{"email": "baru@test.local", "full_name": "Orang Baru", "role": "anggota", "password": "Rahasia1234"})
	require.Equal(t, 201, resp.Code, resp.Body.String())
	var created userBody
	resp.JSON(t, &created)
	require.NotContains(t, resp.Body.String(), "password")

	testutil.AssertProblem(t, admin.POST("/users", map[string]any{"email": "baru@test.local", "full_name": "Dup", "role": "anggota", "password": "Rahasia1234"}), 409, "CONFLICT")
	testutil.AssertProblem(t, admin.POST("/users", map[string]any{"email": "x@test.local", "full_name": "X", "role": "anggota", "password": "pendek"}), 422, "VALIDATION_ERROR")

	require.Equal(t, 200, env.NewClient().POST("/auth/login", map[string]string{"email": "baru@test.local", "password": "Rahasia1234"}).Code)

	var list struct {
		Data []map[string]any `json:"data"`
		Meta struct{ Total int }
	}
	r := admin.GET("/users?q=baru&role=anggota&sort=-full_name")
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &list)
	require.Len(t, list.Data, 1)
	require.Equal(t, 1, list.Meta.Total)
	testutil.AssertProblem(t, admin.GET("/users?sort=password_hash"), 422, "VALIDATION_ERROR")

	// nonaktifkan: refresh dicabut & tidak bisa login
	victim := env.NewClient()
	victim.Login("baru@test.local", "Rahasia1234")
	require.Equal(t, 200, admin.PATCH("/users/"+created.Data.ID, map[string]any{"is_active": false}).Code)
	testutil.AssertProblem(t, victim.POST("/auth/refresh", nil), 401, "UNAUTHENTICATED")
	testutil.AssertProblem(t, env.NewClient().POST("/auth/login", map[string]string{"email": "baru@test.local", "password": "Rahasia1234"}), 401, "UNAUTHENTICATED")

	// reset password
	rp := admin.POST("/users/"+created.Data.ID+"/reset-password", nil)
	require.Equal(t, 200, rp.Code, rp.Body.String())
	var tp struct {
		Data struct {
			TemporaryPassword string `json:"temporary_password"`
		}
	}
	rp.JSON(t, &tp)
	require.Len(t, tp.Data.TemporaryPassword, 12)

	// penjaga diri sendiri / super_admin terakhir
	self := fmt.Sprintf("/users/%s", adminU.ID)
	testutil.AssertProblem(t, admin.DELETE(self), 409, "INVALID_STATE")
	testutil.AssertProblem(t, admin.PATCH(self, map[string]any{"is_active": false}), 409, "INVALID_STATE")
	testutil.AssertProblem(t, admin.PATCH(self, map[string]any{"role": "ketua"}), 409, "INVALID_STATE")

	// super_admin kedua: boleh menghapus yang lain, tetapi tidak yang terakhir
	other := env.CreateUser("super_admin")
	require.Equal(t, 204, admin.DELETE("/users/"+other.ID.String()).Code)
	testutil.AssertProblem(t, admin.GET("/users/"+other.ID.String()), 404, "NOT_FOUND")

	// profil sendiri hanya full_name
	pr := admin.PATCH("/users/me", map[string]any{"full_name": "Nama Baru"})
	require.Equal(t, 200, pr.Code, pr.Body.String())
	var pb userBody
	pr.JSON(t, &pb)
	require.Equal(t, "Nama Baru", pb.Data.FullName)
	testutil.AssertProblem(t, admin.PATCH("/users/me", map[string]any{"role": "anggota"}), 422, "VALIDATION_ERROR")

	// audit tercatat
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM audit_logs WHERE org_id=$1 AND entity_type='user'`, env.OrgID).Scan(&n))
	require.GreaterOrEqual(t, n, 5)
}

func TestUsersIsolatedByOrg(t *testing.T) {
	env := testutil.NewTestEnv(t)
	orgB := env.CreateOrg("org-b")
	foreign := env.CreateUserIn(orgB, "anggota")
	admin, _ := env.LoginAs("super_admin")
	testutil.AssertProblem(t, admin.GET("/users/"+foreign.ID.String()), 404, "NOT_FOUND")
	testutil.AssertProblem(t, admin.DELETE("/users/"+foreign.ID.String()), 404, "NOT_FOUND")
}
