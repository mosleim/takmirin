package db_test

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

const migrationsDir = "../../../../packages/db/migrations"

func migrationFiles(t *testing.T, suffix string) []string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(migrationsDir, "*"+suffix))
	require.NoError(t, err)
	require.NotEmpty(t, files)
	sort.Strings(files)
	return files
}

func execFiles(t *testing.T, ctx context.Context, conn *pgx.Conn, files []string) {
	t.Helper()
	for _, f := range files {
		b, err := os.ReadFile(f)
		require.NoError(t, err)
		_, err = conn.Exec(ctx, string(b))
		require.NoError(t, err, f)
	}
}

func reversed(in []string) []string {
	out := make([]string, len(in))
	for i, s := range in {
		out[len(in)-1-i] = s
	}
	return out
}

// scratchDB membuat database sementara (agar siklus down tidak mengganggu takmirin_test
// yang dipakai test lain) dan mengembalikan koneksi ke database itu.
func scratchDB(t *testing.T) (context.Context, *pgx.Conn) {
	t.Helper()
	base := os.Getenv("TEST_DATABASE_URL")
	if base == "" {
		t.Skip("TEST_DATABASE_URL kosong")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, base)
	require.NoError(t, err)
	name := fmt.Sprintf("takmirin_mig_%d", time.Now().UnixNano())
	_, err = admin.Exec(ctx, "CREATE DATABASE "+name)
	require.NoError(t, err)

	u, err := url.Parse(base)
	require.NoError(t, err)
	u.Path = "/" + name
	conn, err := pgx.Connect(ctx, u.String())
	require.NoError(t, err)
	t.Cleanup(func() {
		_ = conn.Close(ctx)
		_, _ = admin.Exec(ctx, "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
		_ = admin.Close(ctx)
	})
	return ctx, conn
}

func tableCount(t *testing.T, ctx context.Context, conn *pgx.Conn) int {
	t.Helper()
	var n int
	require.NoError(t, conn.QueryRow(ctx, `SELECT count(*) FROM information_schema.tables WHERE table_schema='public'`).Scan(&n))
	return n
}

func TestMigrationsUpDownUp(t *testing.T) {
	ctx, conn := scratchDB(t)
	ups, downs := migrationFiles(t, ".up.sql"), migrationFiles(t, ".down.sql")
	require.Len(t, downs, len(ups))

	execFiles(t, ctx, conn, ups)
	require.Greater(t, tableCount(t, ctx, conn), 0)

	execFiles(t, ctx, conn, reversed(downs))
	require.Equal(t, 0, tableCount(t, ctx, conn))
	var fns int
	require.NoError(t, conn.QueryRow(ctx, `SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('set_updated_at','prevent_modification','documents_lock_guard','gen_verify_code')`).Scan(&fns))
	require.Equal(t, 0, fns)

	execFiles(t, ctx, conn, ups)
}

func pgCode(err error) string {
	var pe *pgconn.PgError
	if errors.As(err, &pe) {
		return pe.Code
	}
	return ""
}

type fx struct {
	org, user, file, doc string
}

func seedFixture(t *testing.T, ctx context.Context, conn *pgx.Conn) fx {
	t.Helper()
	var f fx
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO organizations (name, slug) VALUES ('Al Hikmah','al-hikmah') RETURNING id`).Scan(&f.org))
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO users (org_id,email,password_hash,full_name,role) VALUES ($1,'a@b.test','x','A','super_admin') RETURNING id`, f.org).Scan(&f.user))
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO files (org_id,storage_key,original_name,mime_type,size_bytes,sha256,purpose) VALUES ($1,'k1','a.pdf','application/pdf',1,'aa','document') RETURNING id`, f.org).Scan(&f.file))
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO documents (org_id,title,file_id,file_sha256) VALUES ($1,'Doc',$2,'aa') RETURNING id`, f.org, f.file).Scan(&f.doc))
	return f
}

func TestMigrationConstraints(t *testing.T) {
	ctx, conn := scratchDB(t)
	execFiles(t, ctx, conn, migrationFiles(t, ".up.sql"))
	f := seedFixture(t, ctx, conn)

	t.Run("audit_logs append-only", func(t *testing.T) {
		var id string
		require.NoError(t, conn.QueryRow(ctx, `INSERT INTO audit_logs (org_id,action,entity_type) VALUES ($1,'create','x') RETURNING id`, f.org).Scan(&id))
		_, err := conn.Exec(ctx, `UPDATE audit_logs SET summary='y' WHERE id=$1`, id)
		require.Error(t, err)
		require.Contains(t, err.Error(), "append-only")
		_, err = conn.Exec(ctx, `DELETE FROM audit_logs WHERE id=$1`, id)
		require.Error(t, err)
		require.Contains(t, err.Error(), "append-only")
	})

	t.Run("document lock guard", func(t *testing.T) {
		var code string
		require.NoError(t, conn.QueryRow(ctx, `SELECT verify_code FROM documents WHERE id=$1`, f.doc).Scan(&code))
		require.Len(t, code, 12)
		require.Regexp(t, `^[A-Z2-7]{12}$`, code)

		_, err := conn.Exec(ctx, `UPDATE documents SET file_sha256='bb' WHERE id=$1`, f.doc)
		require.NoError(t, err, "belum terkunci boleh diubah")
		_, err = conn.Exec(ctx, `UPDATE documents SET locked_at=now(), status='signing' WHERE id=$1`, f.doc)
		require.NoError(t, err)

		_, err = conn.Exec(ctx, `UPDATE documents SET file_sha256='cc' WHERE id=$1`, f.doc)
		require.Error(t, err)
		require.Contains(t, err.Error(), "locked")
		_, err = conn.Exec(ctx, `UPDATE documents SET deleted_at=now() WHERE id=$1`, f.doc)
		require.Error(t, err)
		_, err = conn.Exec(ctx, `DELETE FROM documents WHERE id=$1`, f.doc)
		require.Error(t, err)
		_, err = conn.Exec(ctx, `UPDATE documents SET status='signed', completed_at=now() WHERE id=$1`, f.doc)
		require.NoError(t, err, "kolom lain tetap boleh")
	})

	t.Run("periods one active", func(t *testing.T) {
		_, err := conn.Exec(ctx, `INSERT INTO periods (org_id,name,start_date,end_date,is_active) VALUES ($1,'P1','2026-01-01','2026-12-31',true)`, f.org)
		require.NoError(t, err)
		_, err = conn.Exec(ctx, `INSERT INTO periods (org_id,name,start_date,end_date,is_active) VALUES ($1,'P2','2027-01-01','2027-12-31',true)`, f.org)
		require.Equal(t, "23505", pgCode(err))
		_, err = conn.Exec(ctx, `INSERT INTO periods (org_id,name,start_date,end_date) VALUES ($1,'P3','2027-01-01','2026-01-01')`, f.org)
		require.Equal(t, "23514", pgCode(err))
	})

	t.Run("letters_out number_text unique", func(t *testing.T) {
		ins := `INSERT INTO letters_out (org_id,recipient,subject,letter_date,number_text) VALUES ($1,'r','s','2026-01-01','001/UM/X/I/2026')`
		_, err := conn.Exec(ctx, ins, f.org)
		require.NoError(t, err)
		_, err = conn.Exec(ctx, ins, f.org)
		require.Equal(t, "23505", pgCode(err))
		_, err = conn.Exec(ctx, `UPDATE letters_out SET deleted_at=now()`)
		require.NoError(t, err)
		_, err = conn.Exec(ctx, ins, f.org)
		require.Equal(t, "23505", pgCode(err), "nomor tidak dipakai ulang walau soft-deleted")
	})

	t.Run("donations plan/due unique and amount check", func(t *testing.T) {
		var donor, plan string
		require.NoError(t, conn.QueryRow(ctx, `INSERT INTO masjid_donors (org_id,name) VALUES ($1,'D') RETURNING id`, f.org).Scan(&donor))
		require.NoError(t, conn.QueryRow(ctx, `INSERT INTO masjid_donation_plans (org_id,donor_id,amount,frequency,day_of_month,start_on) VALUES ($1,$2,1000,'monthly',5,'2026-01-01') RETURNING id`, f.org, donor).Scan(&plan))
		ins := `INSERT INTO masjid_donations (org_id,donor_name,amount,plan_id,due_on) VALUES ($1,'D',1000,$2,'2026-02-05')`
		_, err := conn.Exec(ctx, ins, f.org, plan)
		require.NoError(t, err)
		_, err = conn.Exec(ctx, ins, f.org, plan)
		require.Equal(t, "23505", pgCode(err))

		_, err = conn.Exec(ctx, `INSERT INTO masjid_donations (org_id,donor_name,amount) VALUES ($1,'D',0)`, f.org)
		require.Equal(t, "23514", pgCode(err))
		_, err = conn.Exec(ctx, `INSERT INTO masjid_cash_transactions (org_id,occurred_on,type,category,amount) VALUES ($1,'2026-01-01','in','infaq',0)`, f.org)
		require.Equal(t, "23514", pgCode(err))
		_, err = conn.Exec(ctx, `INSERT INTO masjid_cash_transactions (org_id,occurred_on,type,category,amount) VALUES ($1,'2026-01-01','in','infaq',1)`, f.org)
		require.NoError(t, err)
	})
}

func TestMigrationColumns(t *testing.T) {
	ctx, conn := scratchDB(t)
	execFiles(t, ctx, conn, migrationFiles(t, ".up.sql"))

	const std = "id org_id created_at updated_at deleted_at"
	spec := map[string]string{
		"organizations":            "id name short_name slug kind address phone email website created_at updated_at deleted_at access access_until access_pay_url",
		"organization_settings":    "org_id timezone logo_file_id kop_lines kop_show_logo letter_number_format letter_number_scope letter_number_reset enabled_modules ramadan_ranges masjid_cash_public public_site_enabled updated_at",
		"users":                    std + " email password_hash full_name role member_id is_active signature_file_id last_login_at",
		"refresh_tokens":           "id org_id user_id family_id token_hash expires_at revoked_at replaced_by user_agent ip created_at",
		"files":                    "id org_id storage_key original_name mime_type size_bytes sha256 purpose is_public created_by created_at deleted_at",
		"periods":                  std + " name start_date end_date is_active",
		"positions":                std + " period_id parent_id title description sort_order category",
		"members":                  std + " member_no full_name gender birth_date phone email address join_date status photo_file_id notes",
		"position_assignments":     std + " position_id member_id start_date end_date holder_name note sort_order",
		"letters_in":               std + " agenda_no letter_number sender subject letter_date received_date category summary status created_by",
		"letter_in_attachments":    "letter_in_id file_id org_id created_at",
		"dispositions":             std + " letter_in_id from_user_id to_user_id instruction priority due_date status completed_at note",
		"documents":                std + " title category kind source_letter_out_id file_id file_sha256 status locked_at signed_file_id signed_sha256 verify_code completed_at declined_reason created_by",
		"document_signatures":      "id org_id document_id signer_user_id step_order status signed_at decline_reason doc_sha256 signature_file_id ip user_agent created_at updated_at",
		"audit_logs":               "id org_id actor_user_id actor_name action entity_type entity_id summary changes ip user_agent request_id created_at",
		"letter_templates":         std + " name code subject_default body_html is_active fields",
		"letters_out":              std + " template_id code recipient subject body_html letter_date status review_note signer_ids number_seq number_text number_scope_key number_period_key document_id created_by submitted_at approved_at published_at voided_at void_reason fields field_values",
		"letter_number_counters":   "org_id scope_key period_key last_value updated_at",
		"public_pages":             std + " slug title content_md is_published show_in_nav sort_order published_at created_by",
		"notifications":            "id org_id user_id type title body link read_at created_at",
		"push_subscriptions":       std + " user_id endpoint p256dh auth user_agent",
		"masjid_schedules":         std + " starts_at ends_at kind prayer member_id assignee_name topic notes status h1_notified_at",
		"masjid_schedule_changes":  "id org_id schedule_id from_member_id from_name to_member_id to_name reason changed_by created_at",
		"masjid_kajian":            std + " title speaker_name speaker_member_id category starts_at ends_at location description poster_file_id status attendance_count attendance_notes",
		"masjid_kajian_materials":  "kajian_id file_id title org_id created_at",
		"masjid_donors":            std + " name phone email address is_anonymous notes",
		"masjid_donation_plans":    std + " donor_id amount frequency day_of_week day_of_month start_on end_on purpose is_active last_generated_on",
		"masjid_donations":         std + " donor_id donor_name amount status received_on due_on method purpose is_anonymous receipt_no plan_id cash_transaction_id note",
		"masjid_cash_transactions": std + " occurred_on type category amount description source donation_id attachment_file_id created_by",
		"signup_requests":          std + " org_name org_kind slug full_name email password_hash token_hash expires_at",
		"password_reset_tokens":    std + " user_id email token_hash expires_at",
	}

	rows, err := conn.Query(ctx, `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'`)
	require.NoError(t, err)
	existing := map[string]bool{}
	for rows.Next() {
		var n string
		require.NoError(t, rows.Scan(&n))
		existing[n] = true
	}
	rows.Close()
	for tbl := range existing {
		require.Contains(t, spec, tbl, "tabel tidak ada di spek")
	}

	for tbl, cols := range spec {
		require.True(t, existing[tbl], "tabel %s hilang", tbl)
		got := map[string]bool{}
		r, err := conn.Query(ctx, `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`, tbl)
		require.NoError(t, err)
		for r.Next() {
			var c string
			require.NoError(t, r.Scan(&c))
			got[c] = true
		}
		r.Close()
		want := strings.Fields(cols)
		for _, c := range want {
			require.True(t, got[c], "%s.%s hilang", tbl, c)
		}
		require.Len(t, got, len(want), "%s: kolom tidak sama persis", tbl)
	}
}

// Turun 000011 harus gagal dengan pesan jelas selama masih ada pemegang nama saja; baris terhapus dibuang.
func TestMigrationHolderNameDown(t *testing.T) {
	ctx, conn := scratchDB(t)
	execFiles(t, ctx, conn, migrationFiles(t, ".up.sql"))
	var down []string
	for _, f := range migrationFiles(t, ".down.sql") {
		if strings.Contains(f, "000011_") {
			down = []string{f}
		}
	}
	require.Len(t, down, 1)
	sqlText, err := os.ReadFile(down[0])
	require.NoError(t, err)

	var org, period, pos, asg string
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO organizations (name,short_name,slug,kind) VALUES ('Org','Org','org','masjid') RETURNING id::text`).Scan(&org))
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO periods (org_id,name,start_date,end_date) VALUES ($1,'P','2026-01-01','2027-01-01') RETURNING id::text`, org).Scan(&period))
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO positions (org_id,period_id,title) VALUES ($1,$2,'Ketua') RETURNING id::text`, org, period).Scan(&pos))
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO position_assignments (org_id,position_id,holder_name,start_date) VALUES ($1,$2,'Nama Rekaan','2026-01-01') RETURNING id::text`, org, pos).Scan(&asg))

	_, err = conn.Exec(ctx, string(sqlText))
	require.ErrorContains(t, err, "masih ada pemegang jabatan tanpa data anggota")

	_, err = conn.Exec(ctx, `UPDATE position_assignments SET deleted_at = now() WHERE id=$1`, asg)
	require.NoError(t, err)
	_, err = conn.Exec(ctx, string(sqlText))
	require.NoError(t, err)
}

// Naik 000011 mengisi sort_order data lama mengikuti urutan tampil sebelumnya (tanggal mulai, nama) per jabatan.
func TestMigrationHolderOrderBackfill(t *testing.T) {
	ctx, conn := scratchDB(t)
	var before, rest []string
	for _, f := range migrationFiles(t, ".up.sql") {
		if filepath.Base(f) < "000011_" {
			before = append(before, f)
		} else {
			rest = append(rest, f)
		}
	}
	execFiles(t, ctx, conn, before)

	var org, period, pos string
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO organizations (name,short_name,slug,kind) VALUES ('Org','Org','org','masjid') RETURNING id::text`).Scan(&org))
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO periods (org_id,name,start_date,end_date) VALUES ($1,'P','2026-01-01','2027-01-01') RETURNING id::text`, org).Scan(&period))
	require.NoError(t, conn.QueryRow(ctx, `INSERT INTO positions (org_id,period_id,title) VALUES ($1,$2,'Ketua') RETURNING id::text`, org, period).Scan(&pos))
	for _, h := range [][2]string{{"Citra", "2026-02-01"}, {"Budi", "2026-02-01"}, {"Dewi", "2026-01-01"}} {
		var member string
		require.NoError(t, conn.QueryRow(ctx, `INSERT INTO members (org_id,full_name) VALUES ($1,$2) RETURNING id::text`, org, h[0]).Scan(&member))
		_, err := conn.Exec(ctx, `INSERT INTO position_assignments (org_id,position_id,member_id,start_date) VALUES ($1,$2,$3,$4)`, org, pos, member, h[1])
		require.NoError(t, err)
	}
	execFiles(t, ctx, conn, rest)

	var got string
	require.NoError(t, conn.QueryRow(ctx, `SELECT string_agg(m.full_name || ':' || pa.sort_order, ',' ORDER BY pa.sort_order)
		FROM position_assignments pa JOIN members m ON m.id = pa.member_id`).Scan(&got))
	require.Equal(t, "Dewi:1,Budi:2,Citra:3", got)
}
