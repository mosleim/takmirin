// Package modules: registry modul opsional (feature flag per organisasi) dan pengecekan Enabled berkas cache.
package modules

import (
	"context"
	"errors"
	"slices"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	db "github.com/takmirin/api/internal/db/gen"
)

// Info satu modul di katalog.
type Info struct {
	Key         string
	Name        string
	Description string
}

// Catalog daftar modul yang dikenal (saat ini hanya masjid).
func Catalog() []Info {
	return []Info{{Key: "masjid", Name: "Masjid", Description: "Jadwal imam & khatib, kajian, kas, dan donatur."}}
}

// Valid true bila key ada di katalog.
func Valid(key string) bool {
	return slices.ContainsFunc(Catalog(), func(i Info) bool { return i.Key == key })
}

const cacheTTL = 30 * time.Second

type entry struct {
	mods []string
	exp  time.Time
}

// Checker memeriksa modul aktif per org dengan cache 30 detik.
type Checker struct {
	q     *db.Queries
	mu    sync.Mutex
	cache map[uuid.UUID]entry
	now   func() time.Time
}

// NewChecker membuat Checker.
func NewChecker(q *db.Queries) *Checker {
	return &Checker{q: q, cache: map[uuid.UUID]entry{}, now: time.Now}
}

// Enabled true bila key aktif di organization_settings.enabled_modules org.
func (c *Checker) Enabled(ctx context.Context, orgID uuid.UUID, key string) (bool, error) {
	c.mu.Lock()
	e, ok := c.cache[orgID]
	c.mu.Unlock()
	if !ok || c.now().After(e.exp) {
		mods, err := c.q.GetEnabledModules(ctx, orgID)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return false, err
		}
		e = entry{mods: mods, exp: c.now().Add(cacheTTL)}
		c.mu.Lock()
		c.cache[orgID] = e
		c.mu.Unlock()
	}
	return slices.Contains(e.mods, key), nil
}

// Invalidate menghapus cache org (dipanggil setModuleEnabled).
func (c *Checker) Invalidate(orgID uuid.UUID) {
	c.mu.Lock()
	delete(c.cache, orgID)
	c.mu.Unlock()
}
