// Command seed: seed lengkap idempoten Masjid Al-Hikmah. Data bernomor/berstatus dibuat lewat router yang sama
// dengan produksi (handler -> service), bukan INSERT mentah. Tiap blok dilewati bila datanya sudah ada,
// sehingga menjalankan ulang tidak mengubah jumlah baris tabel mana pun.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"
	_ "time/tzdata" // zona waktu tertanam

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/app/server"
	"github.com/takmirin/api/internal/config"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/spec"
)

const (
	orgSlug  = "al-hikmah"
	password = "Password123!" // sandi dev/QA saja; bukan kredensial produksi
)

var users = []struct{ email, name, role string }{
	{"admin@alhikmah.test", "Admin Al-Hikmah", "super_admin"},
	{"ketua@alhikmah.test", "H. Ahmad Fauzi", "ketua"},
	{"sekretaris@alhikmah.test", "Siti Rahmawati", "sekretaris"},
	{"bendahara@alhikmah.test", "Muhammad Yusuf", "bendahara"},
	{"anggota@alhikmah.test", "Abdul Karim", "anggota"},
}

func main() {
	if err := run(context.Background()); err != nil {
		fmt.Fprintln(os.Stderr, "seed gagal:", err)
		os.Exit(1)
	}
}

type seeder struct {
	ctx     context.Context
	d       *app.Deps
	org     db.Organization
	loc     *time.Location
	now     time.Time // hari ini (zona org), basis semua tanggal relatif
	cl      map[string]*client
	handler *client
	uid     map[string]string // role -> user id
	members []string          // id anggota sesuai memberData
	donors  []string
	// ringkasan
	letterNos []string
}

func run(ctx context.Context) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	// Seeder memanggil router dalam proses (tanpa host organisasi), jadi dipaksa mode satu domain. Datanya dibuat pada
	// slug tetap orgSlug ("al-hikmah"), sedangkan loginnya memakai DEFAULT_ORG_SLUG: keduanya harus sama.
	cfg.BaseDomain = ""
	if cfg.DatabaseURL == "" {
		return errors.New("DATABASE_URL kosong")
	}
	if !cfg.IsDev() && os.Getenv("SEED_ALLOW_NON_DEV") != "1" {
		return errors.New("seed berisi akun dev berkata sandi publik; ditolak saat APP_ENV bukan dev (set SEED_ALLOW_NON_DEV=1 bila sengaja)")
	}
	doc, err := spec.Load()
	if err != nil {
		return err
	}
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	d, err := app.NewDeps(cfg, pool, zerolog.Nop(), doc)
	if err != nil {
		return err
	}
	router, err := server.NewRouter(d)
	if err != nil {
		return err
	}

	s := &seeder{ctx: ctx, d: d, cl: map[string]*client{}, handler: newClient(router), uid: map[string]string{}}
	if err := s.bootstrap(); err != nil {
		return fmt.Errorf("bootstrap: %w", err)
	}
	s.loc, _ = time.LoadLocation("Asia/Jakarta")
	n := time.Now().In(s.loc)
	s.now = time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, s.loc)

	steps := []struct {
		name string
		fn   func() error
	}{
		{"profil & pengaturan", s.profile},
		{"tanda tangan", s.signatures},
		{"periode", s.periods},
		{"anggota & jabatan", s.membersAndPositions},
		{"surat masuk & disposisi", s.lettersIn},
		{"templat & surat keluar", s.lettersOut},
		{"dokumen", s.documents},
		{"halaman situs", s.pages},
		{"jadwal imam & khatib", s.schedules},
		{"kajian", s.kajian},
		{"donatur & donasi", s.donors_},
		{"kas", s.cash},
		{"notifikasi", s.notifications},
	}
	for _, st := range steps {
		if err := st.fn(); err != nil {
			return fmt.Errorf("%s: %w", st.name, err)
		}
	}
	return s.summary()
}

// bootstrap: organisasi, pengaturan default, dan 5 akun (idempoten; user yang ada dibiarkan).
func (s *seeder) bootstrap() error {
	pool := s.d.Pool
	q := s.d.Q
	org, err := q.GetOrganizationBySlug(s.ctx, orgSlug)
	if errors.Is(err, pgx.ErrNoRows) {
		org, err = q.CreateOrganization(s.ctx, db.CreateOrganizationParams{Name: "Masjid Al-Hikmah", ShortName: "AHK", Slug: orgSlug, Kind: "masjid", Address: "Jl. Merdeka No. 1"})
	}
	if err != nil {
		return err
	}
	if err := q.EnsureOrgSettings(s.ctx, db.EnsureOrgSettingsParams{OrgID: org.ID, EnabledModules: []string{"masjid"}}); err != nil {
		return err
	}
	s.org = org
	var hash string
	for _, u := range users {
		var id string
		err := pool.QueryRow(s.ctx, `SELECT id::text FROM users WHERE org_id=$1 AND email=$2 AND deleted_at IS NULL`, org.ID, u.email).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			if hash == "" {
				if hash, err = auth.Hash(password); err != nil {
					return err
				}
			}
			err = pool.QueryRow(s.ctx, `INSERT INTO users (org_id, email, password_hash, full_name, role) VALUES ($1,$2,$3,$4,$5) RETURNING id::text`,
				org.ID, u.email, hash, u.name, u.role).Scan(&id)
		}
		if err != nil {
			return err
		}
		s.uid[u.role] = id
	}
	return nil
}

// as mengembalikan klien ber-sesi untuk role (login sekali, malas).
func (s *seeder) as(role string) (*client, error) {
	if c, ok := s.cl[role]; ok {
		return c, nil
	}
	for _, u := range users {
		if u.role == role {
			c := newClient(s.handler.h)
			if err := c.login(u.email, password); err != nil {
				return nil, fmt.Errorf("login %s: %w", role, err)
			}
			s.cl[role] = c
			return c, nil
		}
	}
	return nil, fmt.Errorf("role tak dikenal: %s", role)
}

// empty true bila query hitung (dengan $1 = org_id) bernilai 0 -> blok perlu dijalankan.
func (s *seeder) empty(query string) (bool, error) {
	var n int
	if err := s.d.Pool.QueryRow(s.ctx, query, s.org.ID).Scan(&n); err != nil {
		return false, err
	}
	return n == 0, nil
}

func (s *seeder) day(offset int) time.Time { return s.now.AddDate(0, 0, offset) }
func ymd(t time.Time) string               { return t.Format("2006-01-02") }

func (s *seeder) at(offset, h, m int) time.Time {
	t := s.day(offset)
	return time.Date(t.Year(), t.Month(), t.Day(), h, m, 0, 0, s.loc)
}

func (s *seeder) summary() error {
	pool := s.d.Pool
	tables := []string{"users", "periods", "positions", "position_assignments", "members", "letters_in", "dispositions", "letter_templates",
		"letters_out", "documents", "document_signatures", "public_pages", "masjid_schedules", "masjid_schedule_changes", "masjid_kajian",
		"masjid_donors", "masjid_donations", "masjid_donation_plans", "masjid_cash_transactions", "notifications"}
	fmt.Println("== Ringkasan data (org Masjid Al-Hikmah)")
	for _, t := range tables {
		var n int
		if err := pool.QueryRow(s.ctx, fmt.Sprintf(`SELECT count(*) FROM %s WHERE org_id=$1`, t), s.org.ID).Scan(&n); err != nil {
			return err
		}
		fmt.Printf("  %-26s %d\n", t, n)
	}
	rows, err := pool.Query(s.ctx, `SELECT verify_code FROM documents WHERE org_id=$1 AND status='signed' ORDER BY created_at LIMIT 3`, s.org.ID)
	if err != nil {
		return err
	}
	defer rows.Close()
	var codes []string
	for rows.Next() {
		var c string
		if err := rows.Scan(&c); err != nil {
			return err
		}
		codes = append(codes, c)
	}
	var lastNo string
	_ = pool.QueryRow(s.ctx, `SELECT coalesce(number_text,'') FROM letters_out WHERE org_id=$1 AND number_seq IS NOT NULL ORDER BY number_seq DESC LIMIT 1`, s.org.ID).Scan(&lastNo)
	fmt.Println("== Akun (sandi semua akun: " + password + " — hanya untuk dev/QA)")
	for _, u := range users {
		fmt.Printf("  %-12s %s\n", u.role, u.email)
	}
	fmt.Println("== URL (port host dapat diubah lewat .env)")
	fmt.Println("  Web      http://localhost:5173  (host: WEB_HOST_PORT)")
	fmt.Println("  API      http://localhost:8080  (host: API_HOST_PORT)")
	fmt.Println("  Publik   http://localhost:5173/p/" + orgSlug)
	for _, c := range codes {
		fmt.Println("  Verifikasi dokumen  http://localhost:5173/verifikasi/" + c)
	}
	if lastNo != "" {
		fmt.Println("  Nomor surat keluar terakhir: " + lastNo)
	}
	fmt.Println("seed ok")
	return nil
}
