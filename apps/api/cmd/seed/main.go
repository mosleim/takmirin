// Command seed: seed bootstrap idempoten (organisasi Al-Hikmah, pengaturan default, 5 user). 13-be memperluasnya.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/auth"
)

const (
	orgSlug  = "al-hikmah"
	password = "Password123!"
)

var users = []struct{ email, name, role string }{
	{"admin@alhikmah.test", "Admin Al-Hikmah", "super_admin"},
	{"ketua@alhikmah.test", "Ketua Takmir", "ketua"},
	{"sekretaris@alhikmah.test", "Sekretaris Takmir", "sekretaris"},
	{"bendahara@alhikmah.test", "Bendahara Takmir", "bendahara"},
	{"anggota@alhikmah.test", "Anggota Jamaah", "anggota"},
}

func main() {
	if err := run(context.Background()); err != nil {
		fmt.Fprintln(os.Stderr, "seed gagal:", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL kosong")
	}
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	q := db.New(pool)

	org, err := q.GetOrganizationBySlug(ctx, orgSlug)
	if errors.Is(err, pgx.ErrNoRows) {
		org, err = q.CreateOrganization(ctx, db.CreateOrganizationParams{Name: "Masjid Al-Hikmah", ShortName: "MAH", Slug: orgSlug, Kind: "masjid", Address: "Jl. Merdeka No. 1"})
	}
	if err != nil {
		return err
	}
	if err := q.EnsureOrgSettings(ctx, db.EnsureOrgSettingsParams{OrgID: org.ID, EnabledModules: []string{"masjid"}}); err != nil {
		return err
	}
	created := 0
	for _, u := range users {
		// idempoten: user yang sudah ada (org_id,email) dibiarkan, termasuk sandinya.
		hash, err := auth.Hash(password)
		if err != nil {
			return err
		}
		tag, err := pool.Exec(ctx, `INSERT INTO users (org_id, email, password_hash, full_name, role) VALUES ($1,$2,$3,$4,$5)
			ON CONFLICT (org_id, email) WHERE deleted_at IS NULL DO NOTHING`, org.ID, u.email, hash, u.name, u.role)
		if err != nil {
			return err
		}
		created += int(tag.RowsAffected())
	}
	fmt.Printf("seed ok: org %s, %d user baru dari %d\n", org.Slug, created, len(users))
	return nil
}
