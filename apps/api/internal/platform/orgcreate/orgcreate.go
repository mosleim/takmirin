// Package orgcreate membuat organisasi beserta super_admin pertamanya.
// Dipakai bersama oleh `server bootstrap` dan verifikasi pendaftaran mandiri.
package orgcreate

import (
	"context"

	"github.com/jackc/pgx/v5"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/audit"
	"github.com/takmirin/api/internal/platform/auth"
)

// Params masukan yang sudah divalidasi pemanggil. PasswordHash hasil auth.Hash, bukan sandi.
type Params struct {
	Name     string
	Slug     string
	Kind     string // "umum" atau "masjid"
	Email    string
	FullName string
	// PasswordHash hash Argon2id sandi super_admin.
	PasswordHash string
	// AuditSummary keterangan asal pembuatan, disambung ke ringkasan kedua baris audit:
	// "oleh bootstrap" -> "Organisasi dibuat oleh bootstrap" dan "super_admin pertama dibuat oleh bootstrap".
	AuditSummary string
}

// Create membuat organisasi, pengaturan, super_admin, dan audit keduanya di dalam tx.
// Tidak meng-commit. Slug yang sudah terpakai menghasilkan *pgconn.PgError berkode 23505.
// Claims di ctx diabaikan: audit selalu tercatat pada organisasi baru, tanpa pelaku.
func Create(ctx context.Context, tx pgx.Tx, q *db.Queries, p Params) (db.Organization, db.User, error) {
	ctx = auth.WithoutClaims(ctx)
	q = q.WithTx(tx)
	org, err := q.CreateOrganization(ctx, db.CreateOrganizationParams{Name: p.Name, Slug: p.Slug, Kind: p.Kind})
	if err != nil {
		return db.Organization{}, db.User{}, err
	}
	if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "organization", EntityID: org.ID, OrgID: org.ID,
		Summary: "Organisasi dibuat " + p.AuditSummary}); err != nil {
		return db.Organization{}, db.User{}, err
	}
	u, err := AddAdmin(ctx, tx, q, org, p)
	if err != nil {
		return db.Organization{}, db.User{}, err
	}
	return org, u, nil
}

// AddAdmin melengkapi organisasi yang sudah ada: pengaturan (modul masjid bila kind masjid),
// super_admin, dan auditnya. Name, Slug, dan Kind pada p diabaikan. Tidak meng-commit.
//
// Jangan pernah bisa dicapai dari pendaftaran publik: fungsi ini memberi super_admin atas organisasi yang
// sudah ada. Pemakainya hanya bootstrap (dan Create untuk organisasi yang baru saja dibuatnya).
func AddAdmin(ctx context.Context, tx pgx.Tx, q *db.Queries, org db.Organization, p Params) (db.User, error) {
	ctx = auth.WithoutClaims(ctx)
	q = q.WithTx(tx)
	mods := []string{}
	if org.Kind == "masjid" {
		mods = []string{"masjid"}
	}
	if err := q.EnsureOrgSettings(ctx, db.EnsureOrgSettingsParams{OrgID: org.ID, EnabledModules: mods}); err != nil {
		return db.User{}, err
	}
	u, err := q.CreateUser(ctx, db.CreateUserParams{OrgID: org.ID, Email: p.Email, PasswordHash: p.PasswordHash, FullName: p.FullName, Role: "super_admin"})
	if err != nil {
		return db.User{}, err
	}
	if err := audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "user", EntityID: u.ID, OrgID: org.ID,
		Summary: "super_admin pertama dibuat " + p.AuditSummary, Changes: map[string]any{"email": p.Email, "role": "super_admin"}}); err != nil {
		return db.User{}, err
	}
	return u, nil
}
