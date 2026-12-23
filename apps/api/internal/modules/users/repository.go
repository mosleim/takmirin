package users

import (
	"context"

	"github.com/google/uuid"

	db "github.com/takmirin/api/internal/db/gen"
)

// repository membungkus query sqlc modul users (semua terikat org_id).
type repository struct{ q *db.Queries }

func (r repository) get(ctx context.Context, orgID, id uuid.UUID) (db.User, error) {
	return r.q.GetUser(ctx, db.GetUserParams{OrgID: orgID, ID: id})
}

func (r repository) list(ctx context.Context, p db.ListUsersParams) ([]db.User, error) {
	return r.q.ListUsers(ctx, p)
}

func (r repository) count(ctx context.Context, p db.CountUsersParams) (int64, error) {
	return r.q.CountUsers(ctx, p)
}

func (r repository) create(ctx context.Context, p db.CreateUserParams) (db.User, error) {
	return r.q.CreateUser(ctx, p)
}

func (r repository) update(ctx context.Context, p db.UpdateUserParams) (db.User, error) {
	return r.q.UpdateUser(ctx, p)
}

func (r repository) updateFullName(ctx context.Context, orgID, id uuid.UUID, name string) (db.User, error) {
	return r.q.UpdateUserFullName(ctx, db.UpdateUserFullNameParams{OrgID: orgID, ID: id, FullName: name})
}

func (r repository) softDelete(ctx context.Context, orgID, id uuid.UUID) (int64, error) {
	return r.q.SoftDeleteUser(ctx, db.SoftDeleteUserParams{OrgID: orgID, ID: id})
}

func (r repository) setPassword(ctx context.Context, orgID, id uuid.UUID, hash string) error {
	return r.q.SetUserPassword(ctx, db.SetUserPasswordParams{OrgID: orgID, ID: id, PasswordHash: hash})
}

// revokeTokens mencabut semua sesi dan tautan lupa sandi pengguna.
func (r repository) revokeTokens(ctx context.Context, orgID, id uuid.UUID) error {
	if err := r.q.RetirePasswordResets(ctx, db.RetirePasswordResetsParams{OrgID: orgID, UserID: id}); err != nil {
		return err
	}
	return r.q.RevokeUserRefreshTokens(ctx, db.RevokeUserRefreshTokensParams{OrgID: orgID, UserID: id})
}

// activeSuperAdmins mengunci baris super_admin aktif (FOR UPDATE) lalu menghitungnya, sehingga dua
// transaksi yang sama-sama menurunkan/menghapus super_admin tidak dapat lolos bersamaan.
func (r repository) activeSuperAdmins(ctx context.Context, orgID uuid.UUID) (int64, error) {
	ids, err := r.q.LockActiveSuperAdmins(ctx, orgID)
	return int64(len(ids)), err
}

func (r repository) memberExists(ctx context.Context, orgID, id uuid.UUID) (bool, error) {
	return r.q.MemberExists(ctx, db.MemberExistsParams{OrgID: orgID, ID: id})
}
