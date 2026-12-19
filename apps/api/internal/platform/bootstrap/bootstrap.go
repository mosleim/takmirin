// Package bootstrap membuat organisasi + super_admin pertama pada instalasi baru (tabel users kosong).
// Dipanggil oleh `server bootstrap`; idempoten: bila sudah ada pengguna, tidak melakukan apa pun.
package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/audit"
	"github.com/takmirin/api/internal/platform/auth"
)

// MinPasswordLen panjang minimal sandi admin awal.
const MinPasswordLen = 12

// advisoryLockKey mencegah dua proses bootstrap bersamaan.
const advisoryLockKey = 7461620001

var slugRe = regexp.MustCompile(`^[a-z0-9-]{3,40}$`)

// Params masukan bootstrap. OrgSlug harus sama dengan DEFAULT_ORG_SLUG (org yang dipakai halaman login).
type Params struct {
	OrgName  string
	OrgSlug  string
	OrgKind  string // "umum" (default) atau "masjid"
	Email    string
	FullName string
	Password string
}

func (p *Params) validate() error {
	p.OrgName, p.Email = strings.TrimSpace(p.OrgName), strings.TrimSpace(p.Email)
	if p.OrgKind == "" {
		p.OrgKind = "umum"
	}
	if p.FullName = strings.TrimSpace(p.FullName); p.FullName == "" {
		p.FullName = "Administrator"
	}
	switch {
	case p.OrgName == "":
		return errors.New("BOOTSTRAP_ORG_NAME wajib diisi")
	case !slugRe.MatchString(p.OrgSlug):
		return errors.New("DEFAULT_ORG_SLUG harus 3-40 karakter a-z, 0-9, atau '-'")
	case p.OrgKind != "umum" && p.OrgKind != "masjid":
		return errors.New("BOOTSTRAP_ORG_KIND harus 'umum' atau 'masjid'")
	case !strings.Contains(p.Email, "@") || strings.ContainsAny(p.Email, " \t"):
		return errors.New("BOOTSTRAP_ADMIN_EMAIL tidak valid")
	case len(p.Password) < MinPasswordLen:
		return fmt.Errorf("BOOTSTRAP_ADMIN_PASSWORD minimal %d karakter", MinPasswordLen)
	case strings.Contains(strings.ToUpper(p.Password), "GANTI"):
		return errors.New("BOOTSTRAP_ADMIN_PASSWORD masih placeholder")
	}
	return nil
}

// Run membuat org + super_admin dalam satu transaksi (dengan audit) bila belum ada pengguna.
// Mengembalikan created=false tanpa error bila instalasi sudah berisi pengguna. Sandi tidak pernah dicatat.
func Run(ctx context.Context, pool *pgxpool.Pool, p Params) (bool, error) {
	if err := p.validate(); err != nil {
		return false, err
	}
	hash, err := auth.Hash(p.Password)
	if err != nil {
		return false, err
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, advisoryLockKey); err != nil {
		return false, err
	}
	var n int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM users`).Scan(&n); err != nil {
		return false, err
	}
	if n > 0 {
		return false, nil
	}
	q := db.New(pool).WithTx(tx)
	org, err := q.GetOrganizationBySlug(ctx, p.OrgSlug)
	if errors.Is(err, pgx.ErrNoRows) {
		org, err = q.CreateOrganization(ctx, db.CreateOrganizationParams{Name: p.OrgName, Slug: p.OrgSlug, Kind: p.OrgKind})
		if err == nil {
			err = audit.Record(ctx, tx, audit.Entry{Action: "create", EntityType: "organization", EntityID: org.ID, OrgID: org.ID, Summary: "Organisasi dibuat oleh bootstrap"})
		}
	}
	if err != nil {
		return false, err
	}
	mods := []string{}
	if org.Kind == "masjid" {
		mods = []string{"masjid"}
	}
	if err := q.EnsureOrgSettings(ctx, db.EnsureOrgSettingsParams{OrgID: org.ID, EnabledModules: mods}); err != nil {
		return false, err
	}
	u, err := q.CreateUser(ctx, db.CreateUserParams{OrgID: org.ID, Email: p.Email, PasswordHash: hash, FullName: p.FullName, Role: "super_admin"})
	if err != nil {
		return false, err
	}
	if err := audit.Record(ctx, tx, audit.Entry{Action: "create", EntityType: "user", EntityID: u.ID, OrgID: org.ID, ActorID: uuid.Nil,
		Summary: "super_admin pertama dibuat oleh bootstrap", Changes: map[string]any{"email": p.Email, "role": "super_admin"}}); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}
