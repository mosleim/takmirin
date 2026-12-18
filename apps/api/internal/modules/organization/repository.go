package organization

import (
	"context"

	"github.com/google/uuid"

	db "github.com/takmirin/api/internal/db/gen"
)

// repository membungkus query sqlc modul organization (terikat org_id / id organisasi).
type repository struct{ q *db.Queries }

func (r repository) org(ctx context.Context, id uuid.UUID) (db.GetOrganizationRow, error) {
	return r.q.GetOrganization(ctx, id)
}

func (r repository) updateOrg(ctx context.Context, p db.UpdateOrganizationParams) (db.Organization, error) {
	return r.q.UpdateOrganization(ctx, p)
}

func (r repository) settings(ctx context.Context, orgID uuid.UUID) (db.OrganizationSetting, error) {
	return r.q.GetOrganizationSettings(ctx, orgID)
}

func (r repository) updateSettings(ctx context.Context, p db.UpdateOrganizationSettingsParams) (db.OrganizationSetting, error) {
	return r.q.UpdateOrganizationSettings(ctx, p)
}

func (r repository) setModules(ctx context.Context, orgID uuid.UUID, mods []string) ([]string, error) {
	return r.q.SetEnabledModules(ctx, db.SetEnabledModulesParams{OrgID: orgID, EnabledModules: mods})
}

func (r repository) file(ctx context.Context, orgID, id uuid.UUID) (db.File, error) {
	return r.q.GetFile(ctx, db.GetFileParams{OrgID: orgID, ID: id})
}

func (r repository) settingsForUpdate(ctx context.Context, orgID uuid.UUID) (db.OrganizationSetting, error) {
	return r.q.GetOrganizationSettingsForUpdate(ctx, orgID)
}
