package auth

import (
	"context"
	"net/netip"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	db "github.com/takmirin/api/internal/db/gen"
)

// repository membungkus query sqlc modul auth. Semua query terikat org_id.
type repository struct{ q *db.Queries }

func (r repository) loginUser(ctx context.Context, orgSlug, email string) (db.User, error) {
	return r.q.GetLoginUser(ctx, db.GetLoginUserParams{OrgSlug: orgSlug, Email: email})
}

func (r repository) user(ctx context.Context, orgID, id uuid.UUID) (db.User, error) {
	return r.q.GetUser(ctx, db.GetUserParams{OrgID: orgID, ID: id})
}

func (r repository) touchLastLogin(ctx context.Context, orgID, id uuid.UUID) error {
	return r.q.TouchLastLogin(ctx, db.TouchLastLoginParams{OrgID: orgID, ID: id})
}

func (r repository) createToken(ctx context.Context, orgID, userID, family uuid.UUID, hash string, ip *netip.Addr, ua string) (uuid.UUID, error) {
	return r.q.CreateRefreshToken(ctx, db.CreateRefreshTokenParams{
		OrgID: orgID, UserID: userID, FamilyID: family, TokenHash: hash,
		ExpiresAt: time.Now().Add(30 * 24 * time.Hour), UserAgent: ua, Ip: ip,
	})
}

func (r repository) tokenForUpdate(ctx context.Context, hash string) (db.RefreshToken, error) {
	return r.q.GetRefreshTokenForUpdate(ctx, hash)
}

func (r repository) rotate(ctx context.Context, orgID, id, newID uuid.UUID) (int64, error) {
	return r.q.RotateRefreshToken(ctx, db.RotateRefreshTokenParams{OrgID: orgID, ID: id, NewID: &newID})
}

func (r repository) revokeFamily(ctx context.Context, orgID, family uuid.UUID) error {
	return r.q.RevokeRefreshFamily(ctx, db.RevokeRefreshFamilyParams{OrgID: orgID, FamilyID: family})
}

func (r repository) revokeAll(ctx context.Context, orgID, userID uuid.UUID) error {
	return r.q.RevokeUserRefreshTokens(ctx, db.RevokeUserRefreshTokensParams{OrgID: orgID, UserID: userID})
}

func (r repository) revokeExcept(ctx context.Context, orgID, userID, family uuid.UUID) error {
	return r.q.RevokeUserRefreshTokensExceptFamily(ctx, db.RevokeUserRefreshTokensExceptFamilyParams{OrgID: orgID, UserID: userID, ExceptFamily: family})
}

func (r repository) setPassword(ctx context.Context, orgID, id uuid.UUID, hash string) error {
	return r.q.SetUserPassword(ctx, db.SetUserPasswordParams{OrgID: orgID, ID: id, PasswordHash: hash})
}

// retireResets mematikan tautan lupa sandi yang masih beredar.
func (r repository) retireResets(ctx context.Context, orgID, userID uuid.UUID) error {
	return r.q.RetirePasswordResets(ctx, db.RetirePasswordResetsParams{OrgID: orgID, UserID: userID})
}

// meData mengambil org (+logo) dan modul aktif untuk Me.
func (r repository) meData(ctx context.Context, orgID uuid.UUID) (db.GetOrganizationRow, []string, error) {
	org, err := r.q.GetOrganization(ctx, orgID)
	if err != nil {
		return org, nil, err
	}
	mods, err := r.q.GetEnabledModules(ctx, orgID)
	if err != nil && err != pgx.ErrNoRows { //nolint:errorlint // sentinel langsung
		return org, nil, err
	}
	return org, mods, nil
}
