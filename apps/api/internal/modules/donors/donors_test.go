package donors_test

import (
	"bytes"
	"compress/zlib"
	"context"
	"fmt"
	"io"
	"os"
	"regexp"
	"sort"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	openapi_types "github.com/oapi-codegen/runtime/types"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/modules/donors"
	"github.com/takmirin/api/internal/modules/donors/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/pdf"
	"github.com/takmirin/api/internal/platform/testutil"
)

type donation struct {
	ID                string  `json:"id"`
	DonorID           *string `json:"donor_id"`
	DonorName         string  `json:"donor_name"`
	Amount            int64   `json:"amount"`
	Status            string  `json:"status"`
	ReceiptNo         *string `json:"receipt_no"`
	ReceivedOn        *string `json:"received_on"`
	CashTransactionID *string `json:"cash_transaction_id"`
	IsAnonymous       bool    `json:"is_anonymous"`
	PlanID            *string `json:"plan_id"`
	DueOn             *string `json:"due_on"`
}

type donationResp struct {
	Data donation `json:"data"`
}

type donationList struct {
	Data []donation `json:"data"`
	Meta struct {
		Total int `json:"total"`
	} `json:"meta"`
}

func ymd(offset int) string { return time.Now().AddDate(0, 0, -offset).Format("2006-01-02") }

var romans = []string{"I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"}

func receiptNo(n int, date string) string {
	d, _ := time.Parse("2006-01-02", date)
	return fmt.Sprintf("KW/%04d/%s/%d", n, romans[d.Month()-1], d.Year())
}

func count(t *testing.T, env *testutil.Env, q string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), q, args...).Scan(&n))
	return n
}

func newDonation(t *testing.T, c *testutil.Client, body map[string]any) donation {
	t.Helper()
	b := map[string]any{"donor_name": "Hamba Tes", "amount": 100000, "method": "tunai", "purpose": "infaq"}
	for k, v := range body {
		if v == nil {
			delete(b, k)
			continue
		}
		b[k] = v
	}
	r := c.POST("/masjid/donations", b)
	require.Equal(t, 201, r.Code, r.Body.String())
	var o donationResp
	r.JSON(t, &o)
	return o.Data
}

func TestTerbilang(t *testing.T) {
	cases := map[int64]string{
		0: "nol", 1: "satu", 7: "tujuh", 10: "sepuluh", 11: "sebelas", 12: "dua belas", 15: "lima belas", 19: "sembilan belas",
		20: "dua puluh", 21: "dua puluh satu", 99: "sembilan puluh sembilan", 100: "seratus", 101: "seratus satu", 110: "seratus sepuluh",
		111: "seratus sebelas", 200: "dua ratus", 215: "dua ratus lima belas", 999: "sembilan ratus sembilan puluh sembilan",
		1000: "seribu", 1001: "seribu satu", 1500: "seribu lima ratus", 2000: "dua ribu", 11000: "sebelas ribu", 21000: "dua puluh satu ribu",
		100000: "seratus ribu", 101000: "seratus satu ribu", 1000000: "satu juta", 1500000: "satu juta lima ratus ribu",
		2025000: "dua juta dua puluh lima ribu", 1000000000: "satu miliar", 1001000000: "satu miliar satu juta",
		1000000000000: "satu triliun", 1000000001000: "satu triliun seribu",
		1234567890123:   "satu triliun dua ratus tiga puluh empat miliar lima ratus enam puluh tujuh juta delapan ratus sembilan puluh ribu seratus dua puluh tiga",
		999999999999999: "sembilan ratus sembilan puluh sembilan triliun sembilan ratus sembilan puluh sembilan miliar sembilan ratus sembilan puluh sembilan juta sembilan ratus sembilan puluh sembilan ribu sembilan ratus sembilan puluh sembilan",
		5000000000000:   "lima triliun",
	}
	for n, want := range cases {
		require.Equal(t, want, donors.Terbilang(n), strconv.FormatInt(n, 10))
	}
}

func TestMaskingByRole(t *testing.T) {
	d := api.Donation{DonorName: "Budi Santoso", IsAnonymous: true, DonorId: ptr(uuid.New())}
	open := api.Donation{DonorName: "Siti", IsAnonymous: false, DonorId: ptr(uuid.New())}
	donor := api.Donor{Name: "Budi Santoso", IsAnonymous: true, Phone: sp("0812"), Email: sp("b@x.id"), Address: sp("Jl. A"), Notes: sp("catatan")}
	for _, tc := range []struct {
		role string
		real bool
	}{{"super_admin", true}, {"ketua", true}, {"bendahara", true}, {"sekretaris", false}, {"anggota", false}, {"", false}} {
		got := donors.MaskDonation(tc.role, d)
		gd := donors.MaskDonor(tc.role, donor)
		if tc.real {
			require.Equal(t, "Budi Santoso", got.DonorName, tc.role)
			require.NotNil(t, got.DonorId)
			require.Equal(t, "0812", *gd.Phone)
		} else {
			require.Equal(t, "Hamba Allah", got.DonorName, tc.role)
			require.Nil(t, got.DonorId)
			require.Equal(t, "Hamba Allah", gd.Name)
			require.Nil(t, gd.Phone)
			require.Nil(t, gd.Email)
			require.Nil(t, gd.Address)
			require.Nil(t, gd.Notes)
		}
		require.Equal(t, "Siti", donors.MaskDonation(tc.role, open).DonorName, "donasi tidak anonim tidak disamarkan")
	}
}

func ptr[T any](v T) *T   { return &v }
func sp(s string) *string { return &s }

func TestMaskingOverAPIAndPublic(t *testing.T) {
	env := testutil.NewTestEnv(t)
	bend, _ := env.LoginAs("bendahara")
	don := newDonation(t, bend, map[string]any{"donor_name": "Budi Santoso", "is_anonymous": true, "received_on": ymd(1), "amount": 250000})
	require.True(t, don.IsAnonymous)

	// tabel peran: yang punya donors:read melihat nama asli; sekretaris/anggota ditolak (tidak pernah menerima nama)
	for _, tc := range []struct {
		role   string
		status int
	}{{"super_admin", 200}, {"ketua", 200}, {"bendahara", 200}, {"sekretaris", 403}, {"anggota", 403}} {
		c, _ := env.LoginAs(tc.role)
		for _, p := range []string{"/masjid/donations", "/masjid/donations/" + don.ID} {
			r := c.GET(p)
			require.Equal(t, tc.status, r.Code, tc.role+" "+p)
			if tc.status == 200 {
				require.Contains(t, r.Body.String(), "Budi Santoso", tc.role)
			} else {
				require.NotContains(t, r.Body.String(), "Budi", tc.role)
			}
		}
	}

	// daftar kas publik tidak membocorkan nama
	_, err := env.Pool.Exec(context.Background(), `UPDATE organization_settings SET masjid_cash_public = true WHERE org_id=$1`, env.OrgID)
	require.NoError(t, err)
	anon := env.NewClient()
	r := anon.GET("/public/al-hikmah/masjid/cash")
	require.Equal(t, 200, r.Code, r.Body.String())
	require.NotContains(t, r.Body.String(), "Budi")
	require.Contains(t, r.Body.String(), "Hamba Allah")
	// juga pada daftar kas internal: deskripsi donasi anonim tidak memuat nama
	require.NotContains(t, bend.GET("/masjid/cash/transactions").Body.String(), "Budi")

	// donatur anonim: bendahara melihat kontak asli
	rd := bend.POST("/masjid/donors", map[string]any{"name": "Pak Anon", "phone": "081234567890", "is_anonymous": true})
	require.Equal(t, 201, rd.Code, rd.Body.String())
	require.Contains(t, rd.Body.String(), "Pak Anon")
}

func TestDonationReceivedIsAtomicWithCashAndReceipt(t *testing.T) {
	env := testutil.NewTestEnv(t)
	bend, _ := env.LoginAs("bendahara")
	ctx := context.Background()
	// injeksi kegagalan: pembuatan kas jumlah 13 gagal; pembaruan donasi received jumlah 14 gagal (setelah nomor dialokasikan)
	for _, q := range []string{
		`CREATE FUNCTION fail_inject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$`,
		`CREATE TRIGGER inj_cash BEFORE INSERT ON masjid_cash_transactions FOR EACH ROW WHEN (NEW.amount = 13) EXECUTE FUNCTION fail_inject()`,
		`CREATE TRIGGER inj_don BEFORE UPDATE ON masjid_donations FOR EACH ROW WHEN (NEW.amount = 14 AND NEW.status = 'received') EXECUTE FUNCTION fail_inject()`,
	} {
		_, err := env.Pool.Exec(ctx, q)
		require.NoError(t, err)
	}
	d1 := ymd(3)
	a := newDonation(t, bend, map[string]any{"received_on": d1, "amount": 100000, "purpose": "zakat"})
	require.Equal(t, "received", a.Status)
	require.Equal(t, receiptNo(1, d1), *a.ReceiptNo)
	require.NotNil(t, a.CashTransactionID)
	var typ, cat, src string
	var amt int64
	require.NoError(t, env.Pool.QueryRow(ctx, `SELECT type, category, source, amount FROM masjid_cash_transactions WHERE donation_id=$1`, a.ID).Scan(&typ, &cat, &src, &amt))
	require.Equal(t, []any{"in", "zakat", "donation", int64(100000)}, []any{typ, cat, src, amt})

	for _, tc := range []struct{ purpose, cat string }{{"infaq", "donasi"}, {"sedekah", "donasi"}, {"wakaf", "wakaf"}, {"pembangunan", "donasi"}, {"lainnya", "lainnya"}} {
		x := newDonation(t, bend, map[string]any{"received_on": d1, "purpose": tc.purpose})
		require.NoError(t, env.Pool.QueryRow(ctx, `SELECT category FROM masjid_cash_transactions WHERE id=$1`, *x.CashTransactionID).Scan(&cat))
		require.Equal(t, tc.cat, cat, tc.purpose)
	}
	next := 7 // 1 + 5 di atas -> berikutnya nomor 7

	// kegagalan pembuatan kas -> donasi ikut batal, tanpa nomor bolong
	before := count(t, env, `SELECT count(*) FROM masjid_donations`)
	r := bend.POST("/masjid/donations", map[string]any{"donor_name": "X", "amount": 13, "method": "tunai", "purpose": "infaq", "received_on": d1})
	require.Equal(t, 500, r.Code, r.Body.String())
	// kegagalan setelah nomor dialokasikan -> counter ikut rollback
	r = bend.POST("/masjid/donations", map[string]any{"donor_name": "X", "amount": 14, "method": "tunai", "purpose": "infaq", "received_on": d1})
	require.Equal(t, 500, r.Code, r.Body.String())
	require.Equal(t, before, count(t, env, `SELECT count(*) FROM masjid_donations`))
	require.Equal(t, 6, count(t, env, `SELECT count(*) FROM masjid_cash_transactions`))
	ok := newDonation(t, bend, map[string]any{"received_on": d1})
	require.Equal(t, receiptNo(next, d1), *ok.ReceiptNo, "nomor kwitansi tidak boleh bolong setelah kegagalan")

	// pending: tanpa kas & kwitansi; confirm membuatnya
	p := newDonation(t, bend, map[string]any{"due_on": ymd(0)})
	require.Equal(t, "pending", p.Status)
	require.Nil(t, p.ReceiptNo)
	require.Nil(t, p.CashTransactionID)
	testutil.AssertProblem(t, bend.GET("/masjid/donations/"+p.ID+"/receipt"), 409, "INVALID_STATE")
	r = bend.POST("/masjid/donations/"+p.ID+"/confirm", map[string]any{})
	require.Equal(t, 200, r.Code, r.Body.String())
	var cf donationResp
	r.JSON(t, &cf)
	require.Equal(t, "received", cf.Data.Status)
	require.Equal(t, receiptNo(next+1, ymd(0)), *cf.Data.ReceiptNo)
	require.Equal(t, ymd(0), *cf.Data.ReceivedOn)
	require.NotNil(t, cf.Data.CashTransactionID)
	testutil.AssertProblem(t, bend.POST("/masjid/donations/"+p.ID+"/confirm", map[string]any{}), 409, "INVALID_STATE")
	testutil.AssertProblem(t, bend.POST("/masjid/donations/"+p.ID+"/cancel", nil), 409, "INVALID_STATE")

	// batalkan pending
	q := newDonation(t, bend, nil)
	r = bend.POST("/masjid/donations/"+q.ID+"/cancel", nil)
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Contains(t, r.Body.String(), `"cancelled"`)
	testutil.AssertProblem(t, bend.POST("/masjid/donations/"+q.ID+"/confirm", map[string]any{}), 409, "INVALID_STATE")
	testutil.AssertProblem(t, bend.PATCH("/masjid/donations/"+q.ID, map[string]any{"amount": 5}), 409, "INVALID_STATE")

	// tahun berbeda -> counter terpisah
	old := newDonation(t, bend, map[string]any{"received_on": "2025-12-01"})
	require.Equal(t, "KW/0001/XII/2025", *old.ReceiptNo)

	// transaksi kas sumber donasi tak dapat diubah/dihapus langsung
	cash := *a.CashTransactionID
	testutil.AssertProblem(t, bend.PATCH("/masjid/cash/transactions/"+cash, map[string]any{"amount": 1}), 409, "INVALID_STATE")
	r = bend.DELETE("/masjid/cash/transactions/" + cash)
	testutil.AssertProblem(t, r, 409, "INVALID_STATE")
	require.Contains(t, r.Body.String(), a.ID)

	// update donasi received menyinkronkan kas (jumlah/tanggal/kategori) + audit
	d2 := ymd(5)
	r = bend.PATCH("/masjid/donations/"+a.ID, map[string]any{"amount": 175000, "received_on": d2, "purpose": "wakaf"})
	require.Equal(t, 200, r.Code, r.Body.String())
	var gotDate time.Time
	require.NoError(t, env.Pool.QueryRow(ctx, `SELECT category, amount, occurred_on FROM masjid_cash_transactions WHERE id=$1`, cash).Scan(&cat, &amt, &gotDate))
	require.Equal(t, "wakaf", cat)
	require.EqualValues(t, 175000, amt)
	require.Equal(t, d2, gotDate.Format("2006-01-02"))
	require.Equal(t, receiptNo(1, d1), *newGet(t, bend, a.ID).ReceiptNo, "nomor kwitansi tetap")
	testutil.AssertProblem(t, bend.PATCH("/masjid/donations/"+a.ID, map[string]any{"amount": 0}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, bend.PATCH("/masjid/donations/"+p.ID, map[string]any{"amount": 14}), 500, "INTERNAL") // kas tak disinkron sebagian
	require.EqualValues(t, 100000, newGet(t, bend, p.ID).Amount)
	require.GreaterOrEqual(t, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='cash_transaction' AND summary LIKE 'Menyinkronkan%'`), 1)

	// hapus: donasi + kas terkait di-soft-delete; nomor tidak dipakai ulang
	require.Equal(t, 204, bend.DELETE("/masjid/donations/"+ok.ID).Code)
	testutil.AssertProblem(t, bend.GET("/masjid/donations/"+ok.ID), 404, "NOT_FOUND")
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM masjid_cash_transactions WHERE donation_id=$1 AND deleted_at IS NULL`, ok.ID))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='cash_transaction' AND action='delete'`))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='donation' AND action='delete'`))
	again := newDonation(t, bend, map[string]any{"received_on": d1})
	require.Equal(t, receiptNo(next+2, d1), *again.ReceiptNo, "nomor yang sudah dipakai tidak dipakai ulang")
}

func newGet(t *testing.T, c *testutil.Client, id string) donation {
	t.Helper()
	r := c.GET("/masjid/donations/" + id)
	require.Equal(t, 200, r.Code, r.Body.String())
	var o donationResp
	r.JSON(t, &o)
	return o.Data
}

func TestConcurrentDonationsGetUniqueContiguousReceipts(t *testing.T) {
	env := testutil.NewTestEnv(t)
	u := env.CreateUser("bendahara")
	claims := pauth.Claims{UserID: u.ID, OrgID: env.OrgID, Role: "bendahara"}
	ctx := pauth.WithClaims(context.Background(), claims)
	svc := donors.NewService(env.Deps)
	on := openapi_types.Date{Time: time.Now().AddDate(0, 0, -2).UTC().Truncate(24 * time.Hour)}

	const n = 30
	var wg sync.WaitGroup
	var mu sync.Mutex
	var nums []string
	var errs []error
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			name := "Donatur"
			out, err := svc.CreateDonation(ctx, claims, api.CreateDonationRequest{DonorName: &name, Amount: int64(1000 * (i + 1)), Method: "tunai", Purpose: "infaq", ReceivedOn: &on})
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				errs = append(errs, err)
				return
			}
			nums = append(nums, *out.ReceiptNo)
		}(i)
	}
	wg.Wait()
	require.Empty(t, errs)
	sort.Strings(nums)
	for i, got := range nums { // unik dan kontigu 0001..0030
		require.Equal(t, receiptNo(i+1, on.Format("2006-01-02")), got)
	}
	require.Equal(t, n, count(t, env, `SELECT count(DISTINCT cash_transaction_id) FROM masjid_donations`))
	var net, sum int64
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT COALESCE(SUM(amount),0) FROM masjid_cash_transactions`).Scan(&net))
	for i := 0; i < n; i++ {
		sum += int64(1000 * (i + 1))
	}
	require.Equal(t, sum, net)
}

func TestDonorsCRUDRBACAndIsolation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	bend, _ := env.LoginAs("bendahara")
	ketua, _ := env.LoginAs("ketua")
	sek, _ := env.LoginAs("sekretaris")
	angg, _ := env.LoginAs("anggota")
	anon := env.NewClient()

	r := bend.POST("/masjid/donors", map[string]any{"name": "  Haji Umar ", "phone": "081234567891", "email": "umar@example.com", "is_anonymous": true})
	require.Equal(t, 201, r.Code, r.Body.String())
	var dr struct {
		Data struct {
			ID          string `json:"id"`
			Name        string `json:"name"`
			IsAnonymous bool   `json:"is_anonymous"`
		} `json:"data"`
	}
	r.JSON(t, &dr)
	require.Equal(t, "Haji Umar", dr.Data.Name)
	id := dr.Data.ID
	testutil.AssertProblem(t, bend.POST("/masjid/donors", map[string]any{"name": "   "}), 422, "VALIDATION_ERROR")

	// donatur anonim -> donasi anonim secara default, dapat ditimpa
	d := newDonation(t, bend, map[string]any{"donor_id": id, "donor_name": nil, "amount": 5000})
	require.True(t, d.IsAnonymous)
	require.Equal(t, "Haji Umar", d.DonorName)
	d2 := newDonation(t, bend, map[string]any{"donor_id": id, "donor_name": nil, "is_anonymous": false})
	require.False(t, d2.IsAnonymous)
	testutil.AssertProblem(t, bend.POST("/masjid/donations", map[string]any{"amount": 5, "method": "tunai", "purpose": "infaq"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, bend.POST("/masjid/donations", map[string]any{"donor_id": uuid.NewString(), "amount": 5, "method": "tunai", "purpose": "infaq"}), 422, "VALIDATION_ERROR")

	// hapus donatur: 409 selama ada donasi pending
	testutil.AssertProblem(t, bend.DELETE("/masjid/donors/"+id), 409, "CONFLICT")
	require.Equal(t, 200, bend.POST("/masjid/donations/"+d.ID+"/cancel", nil).Code)
	require.Equal(t, 200, bend.POST("/masjid/donations/"+d2.ID+"/confirm", map[string]any{}).Code)
	// filter & pencarian
	require.Equal(t, 1, listTotal(t, bend, "/masjid/donors?q=umar"))
	require.Equal(t, 0, listTotal(t, bend, "/masjid/donors?q=zzz"))
	require.Equal(t, 1, listTotal(t, bend, "/masjid/donations?status=received"))
	require.Equal(t, 1, listTotal(t, bend, "/masjid/donations?status=cancelled&donor_id="+id))
	require.Equal(t, 2, listTotal(t, bend, "/masjid/donations?q=haji"))
	require.Equal(t, 0, listTotal(t, bend, "/masjid/donations?purpose=zakat"))
	testutil.AssertProblem(t, bend.GET("/masjid/donors?sort=hack"), 422, "VALIDATION_ERROR")
	require.Equal(t, 204, bend.DELETE("/masjid/donors/"+id).Code)
	testutil.AssertProblem(t, bend.GET("/masjid/donors/"+id), 404, "NOT_FOUND")
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='donor' AND action='delete'`))

	// RBAC: ketua baca saja; sekretaris/anggota/anon tidak
	require.Equal(t, 200, ketua.GET("/masjid/donors").Code)
	require.Equal(t, 200, ketua.GET("/masjid/donations").Code)
	require.Equal(t, 200, ketua.GET("/masjid/donation-plans").Code)
	testutil.AssertProblem(t, ketua.POST("/masjid/donors", map[string]any{"name": "x"}), 403, "FORBIDDEN")
	testutil.AssertProblem(t, ketua.POST("/masjid/donations/"+d2.ID+"/confirm", map[string]any{}), 403, "FORBIDDEN")
	testutil.AssertProblem(t, ketua.GET("/masjid/donations/"+d2.ID+"/receipt"), 403, "FORBIDDEN")
	for _, c := range []*testutil.Client{sek, angg} {
		testutil.AssertProblem(t, c.GET("/masjid/donors"), 403, "FORBIDDEN")
		testutil.AssertProblem(t, c.POST("/masjid/donations", map[string]any{"donor_name": "x", "amount": 1, "method": "tunai", "purpose": "infaq"}), 403, "FORBIDDEN")
		testutil.AssertProblem(t, c.GET("/masjid/donation-plans"), 403, "FORBIDDEN")
	}
	testutil.AssertProblem(t, anon.GET("/masjid/donors"), 401, "UNAUTHENTICATED")

	// isolasi org
	orgB := env.CreateOrg("org-b", "masjid")
	var donorB, donB uuid.UUID
	ctx := context.Background()
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO masjid_donors (org_id, name) VALUES ($1,'B') RETURNING id`, orgB).Scan(&donorB))
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO masjid_donations (org_id, donor_id, donor_name, amount) VALUES ($1,$2,'B',100) RETURNING id`, orgB, donorB).Scan(&donB))
	testutil.AssertProblem(t, bend.GET("/masjid/donors/"+donorB.String()), 404, "NOT_FOUND")
	testutil.AssertProblem(t, bend.PATCH("/masjid/donors/"+donorB.String(), map[string]any{"name": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, bend.GET("/masjid/donations/"+donB.String()), 404, "NOT_FOUND")
	testutil.AssertProblem(t, bend.POST("/masjid/donations/"+donB.String()+"/confirm", map[string]any{}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, bend.DELETE("/masjid/donations/"+donB.String()), 404, "NOT_FOUND")
	testutil.AssertProblem(t, bend.GET("/masjid/donations/"+donB.String()+"/receipt"), 404, "NOT_FOUND")
	testutil.AssertProblem(t, bend.POST("/masjid/donations", map[string]any{"donor_id": donorB.String(), "amount": 5, "method": "tunai", "purpose": "infaq"}), 422, "VALIDATION_ERROR")
	require.Equal(t, 0, listTotal(t, bend, "/masjid/donors?q=B"))

	// modul masjid OFF
	_, err := env.Pool.Exec(ctx, `UPDATE organization_settings SET enabled_modules='{}' WHERE org_id=$1`, env.OrgID)
	require.NoError(t, err)
	env.Deps.Modules.Invalidate(env.OrgID)
	testutil.AssertProblem(t, bend.GET("/masjid/donors"), 404, "MODULE_DISABLED")
	testutil.AssertProblem(t, bend.GET("/masjid/donations"), 404, "MODULE_DISABLED")
	testutil.AssertProblem(t, bend.GET("/masjid/donation-plans"), 404, "MODULE_DISABLED")
}

func listTotal(t *testing.T, c *testutil.Client, path string) int {
	t.Helper()
	r := c.GET(path)
	require.Equal(t, 200, r.Code, r.Body.String())
	var l donationList
	r.JSON(t, &l)
	return l.Meta.Total
}

// ---- donasi rutin ----

func TestPlansValidationAndCRUD(t *testing.T) {
	env := testutil.NewTestEnv(t)
	bend, _ := env.LoginAs("bendahara")
	var donorID string
	r := bend.POST("/masjid/donors", map[string]any{"name": "Rutin A"})
	require.Equal(t, 201, r.Code)
	donorID = jsonField(t, r, "id")

	body := func(extra map[string]any) map[string]any {
		b := map[string]any{"donor_id": donorID, "amount": 50000, "frequency": "monthly", "day_of_month": 5, "start_on": "2026-01-01"}
		for k, v := range extra {
			b[k] = v
		}
		return b
	}
	for name, b := range map[string]map[string]any{
		"monthly tanpa hari":      body(map[string]any{"day_of_month": nil}),
		"monthly hari 29":         body(map[string]any{"day_of_month": 29}),
		"monthly dengan dow":      body(map[string]any{"day_of_week": 1}),
		"weekly tanpa hari":       body(map[string]any{"frequency": "weekly", "day_of_month": nil}),
		"weekly dengan dom":       body(map[string]any{"frequency": "weekly", "day_of_week": 1}),
		"end sebelum start":       body(map[string]any{"end_on": "2025-12-31"}),
		"tujuan tidak dikenal":    body(map[string]any{"purpose": "judi"}),
		"donatur tidak ditemukan": body(map[string]any{"donor_id": uuid.NewString()}),
	} {
		testutil.AssertProblem(t, bend.POST("/masjid/donation-plans", b), 422, "VALIDATION_ERROR")
		_ = name
	}
	r = bend.POST("/masjid/donation-plans", body(nil))
	require.Equal(t, 201, r.Code, r.Body.String())
	id := jsonField(t, r, "id")
	require.Contains(t, r.Body.String(), `"donor_name":"Rutin A"`)
	r = bend.PATCH("/masjid/donation-plans/"+id, map[string]any{"frequency": "weekly", "day_of_week": 3, "amount": 75000})
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Contains(t, r.Body.String(), `"day_of_week":3`)
	require.Contains(t, r.Body.String(), `"day_of_month":null`)
	testutil.AssertProblem(t, bend.PATCH("/masjid/donation-plans/"+id, map[string]any{"day_of_week": 9}), 422, "VALIDATION_ERROR")
	require.Equal(t, 1, listTotal(t, bend, "/masjid/donation-plans"))
	require.Equal(t, 204, bend.DELETE("/masjid/donation-plans/"+id).Code)
	testutil.AssertProblem(t, bend.GET("/masjid/donation-plans/"+id), 404, "NOT_FOUND") // tak ada GET detail di kontrak
	require.Equal(t, 0, listTotal(t, bend, "/masjid/donation-plans"))
	require.Equal(t, 3, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='donation_plan'`))
}

func jsonField(t *testing.T, r *testutil.Response, field string) string {
	t.Helper()
	var o struct {
		Data map[string]any `json:"data"`
	}
	r.JSON(t, &o)
	return fmt.Sprint(o.Data[field])
}

func TestPlansJobIdempotentCappedAndNotifies(t *testing.T) {
	env := testutil.NewTestEnv(t)
	bend, bu := env.LoginAs("bendahara")
	env.CreateUser("bendahara") // bendahara kedua juga diberi tahu
	ctx := context.Background()
	svc := donors.NewService(env.Deps)

	mkDonor := func(name string, anon bool) string {
		r := bend.POST("/masjid/donors", map[string]any{"name": name, "is_anonymous": anon})
		require.Equal(t, 201, r.Code)
		return jsonField(t, r, "id")
	}
	mkPlan := func(b map[string]any) string {
		r := bend.POST("/masjid/donation-plans", b)
		require.Equal(t, 201, r.Code, r.Body.String())
		return jsonField(t, r, "id")
	}
	monthly := mkPlan(map[string]any{"donor_id": mkDonor("Bulanan", true), "amount": 50000, "frequency": "monthly", "day_of_month": 5, "start_on": "2026-01-01"})
	weekly := mkPlan(map[string]any{"donor_id": mkDonor("Mingguan", false), "amount": 10000, "frequency": "weekly", "day_of_week": 1, "start_on": "2025-01-01"})
	ended := mkPlan(map[string]any{"donor_id": mkDonor("Berakhir", false), "amount": 1000, "frequency": "monthly", "day_of_month": 10, "start_on": "2026-01-01", "end_on": "2026-02-28"})
	inactive := mkPlan(map[string]any{"donor_id": mkDonor("Nonaktif", false), "amount": 1000, "frequency": "monthly", "day_of_month": 10, "start_on": "2026-01-01", "is_active": false})
	future := mkPlan(map[string]any{"donor_id": mkDonor("Nanti", false), "amount": 1000, "frequency": "monthly", "day_of_month": 10, "start_on": "2099-01-01"})
	_, _ = inactive, future

	pend := func(plan string) int {
		return count(t, env, `SELECT count(*) FROM masjid_donations WHERE plan_id=$1 AND status='pending'`, plan)
	}
	// 2026-03-10 05:00 WIB. Bulanan tgl 5: 5 Jan, 5 Feb, 5 Mar = 3. Berakhir: 10 Jan, 10 Feb = 2. Mingguan Senin sejak 2025: dibatasi 12.
	now := time.Date(2026, 3, 9, 22, 0, 0, 0, time.UTC)
	for i := 0; i < 3; i++ { // idempoten: tiga kali jalan, hasil sama
		require.NoError(t, svc.RunPlansForTest(ctx, now))
		require.Equal(t, 3, pend(monthly))
		require.Equal(t, 2, pend(ended))
		require.Equal(t, 12, pend(weekly), "tidak lebih dari 12 pending per rencana")
	}
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM masjid_donations WHERE plan_id IN ($1,$2)`, inactive, future))
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM masjid_donations WHERE due_on > '2026-03-10'`))
	var anon bool
	var donorName string
	require.NoError(t, env.Pool.QueryRow(ctx, `SELECT is_anonymous, donor_name FROM masjid_donations WHERE plan_id=$1 LIMIT 1`, monthly).Scan(&anon, &donorName))
	require.True(t, anon)
	require.Equal(t, "Bulanan", donorName)
	// tak ada kas/kwitansi sebelum dikonfirmasi
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM masjid_cash_transactions`))
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM masjid_donations WHERE receipt_no IS NOT NULL`))

	// notifikasi: satu per bendahara pada run pertama saja, digabung
	require.Equal(t, 2, count(t, env, `SELECT count(*) FROM notifications WHERE type='donation_plans'`))
	var title string
	require.NoError(t, env.Pool.QueryRow(ctx, `SELECT title FROM notifications WHERE user_id=$1 AND type='donation_plans'`, bu.ID).Scan(&title))
	require.Equal(t, "17 donasi rutin menunggu konfirmasi", title)

	// konfirmasi satu donasi mingguan -> run berikutnya melengkapi kembali ke 12 (jatuh tempo berikutnya)
	var firstWeekly string
	require.NoError(t, env.Pool.QueryRow(ctx, `SELECT id FROM masjid_donations WHERE plan_id=$1 ORDER BY due_on LIMIT 1`, weekly).Scan(&firstWeekly))
	require.Equal(t, 200, bend.POST("/masjid/donations/"+firstWeekly+"/confirm", map[string]any{}).Code)
	require.NoError(t, svc.RunPlansForTest(ctx, now))
	require.Equal(t, 12, pend(weekly))

	// bulan berikutnya: 5 Apr (WIB) tepat saat tgl 4 Apr 20:00 UTC
	require.NoError(t, svc.RunPlansForTest(ctx, time.Date(2026, 4, 4, 20, 0, 0, 0, time.UTC)))
	require.Equal(t, 4, pend(monthly))
	require.Equal(t, 2, pend(ended), "end_on dihormati")

	// donatur dihapus -> rencana dilewati
	gone := mkDonor("Dihapus", false)
	gonePlan := mkPlan(map[string]any{"donor_id": gone, "amount": 1000, "frequency": "monthly", "day_of_month": 5, "start_on": "2026-01-01"})
	require.Equal(t, 204, bend.DELETE("/masjid/donors/"+gone).Code)
	require.NoError(t, svc.RunPlansForTest(ctx, now))
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM masjid_donations WHERE plan_id=$1`, gonePlan))
	require.Positive(t, count(t, env, `SELECT count(*) FROM audit_logs WHERE action='other' AND entity_type='donation_plan'`))
}

// ---- kwitansi ----

var (
	streamRe = regexp.MustCompile(`(?s)stream\r?\n(.*?)\r?\nendstream`)
	bfcharRe = regexp.MustCompile(`<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]{4})>`)
	bfrangRe = regexp.MustCompile(`<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]{4})>`)
)

func toUnicodeRunes(t *testing.T, pdfBytes []byte) map[rune]bool {
	out := map[rune]bool{}
	for _, m := range streamRe.FindAllSubmatch(pdfBytes, -1) {
		zr, err := zlib.NewReader(bytes.NewReader(m[1]))
		if err != nil {
			continue
		}
		b, _ := io.ReadAll(zr)
		if !bytes.Contains(b, []byte("beginbf")) {
			continue
		}
		for _, e := range bfcharRe.FindAllSubmatch(b, -1) {
			if v, err := strconv.ParseUint(string(e[2]), 16, 32); err == nil {
				out[rune(v)] = true
			}
		}
		for _, e := range bfrangRe.FindAllSubmatch(b, -1) {
			lo, _ := strconv.ParseUint(string(e[1]), 16, 32)
			hi, _ := strconv.ParseUint(string(e[2]), 16, 32)
			u, _ := strconv.ParseUint(string(e[3]), 16, 32)
			for i := uint64(0); i <= hi-lo && i < 512; i++ {
				out[rune(u+i)] = true
			}
		}
	}
	require.NotEmpty(t, out, "PDF tanpa peta ToUnicode: tidak ada teks")
	return out
}

func TestReceiptUsesRealNameAmountAndTerbilang(t *testing.T) {
	env := testutil.NewTestEnv(t)
	bend, bu := env.LoginAs("bendahara")
	ctx := context.Background()
	_, err := env.Pool.Exec(ctx, `UPDATE users SET full_name='Dra. Siti Bendahara' WHERE id=$1`, bu.ID)
	require.NoError(t, err)
	d := newDonation(t, bend, map[string]any{"donor_name": "Zulkifli Wijaya Qodir", "is_anonymous": true, "amount": 1500000, "purpose": "wakaf", "received_on": ymd(1)})

	html, err := donors.NewService(env.Deps).ReceiptHTMLForTest(ctx, env.OrgID, uuid.MustParse(d.ID))
	require.NoError(t, err)
	require.Contains(t, html, "KWITANSI")
	require.Contains(t, html, "Zulkifli Wijaya Qodir", "kwitansi memakai nama asli walau donasi anonim")
	require.Contains(t, html, "Rp 1.500.000")
	require.Contains(t, html, "Satu juta lima ratus ribu rupiah")
	require.Contains(t, html, *d.ReceiptNo)
	require.Contains(t, html, "Wakaf")
	require.Contains(t, html, "Jazakumullah khairan")
	require.Contains(t, html, "Dra. Siti Bendahara")
	require.Contains(t, html, ">Bendahara<")

	if os.Getenv("CHROME_BIN") == "" {
		t.Skip("CHROME_BIN kosong: bagian PDF dilewati")
	}
	r := bend.GET("/masjid/donations/" + d.ID + "/receipt")
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Equal(t, "application/pdf", r.Header().Get("Content-Type"))
	require.Contains(t, r.Header().Get("Content-Disposition"), "kwitansi-KW-0001-")
	b := r.Body.Bytes()
	require.True(t, bytes.HasPrefix(b, []byte("%PDF-")))
	if dir := os.Getenv("SAMPLES_DIR"); dir != "" { // sampel untuk docs/samples (dibuat ulang lewat skrip)
		require.NoError(t, os.WriteFile(dir+"/kwitansi-donasi.pdf", b, 0o644))
	}
	pages, err := pdf.PageCount(b)
	require.NoError(t, err)
	require.Equal(t, 1, pages)
	got := toUnicodeRunes(t, b)
	for _, ch := range "Rp KWITANSI Zulkifli Qodir Wijaya Satu juta lima ratus ribu rupiah Jazakumullah khairan Bendahara" {
		if ch != ' ' {
			require.True(t, got[ch], "glyph %q tidak ada di PDF", string(ch))
		}
	}
}
