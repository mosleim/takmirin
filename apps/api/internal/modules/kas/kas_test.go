package kas_test

import (
	"bytes"
	"compress/zlib"
	"context"
	"fmt"
	"io"
	"math/rand"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	openapi_types "github.com/oapi-codegen/runtime/types"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/kas"
	kasapi "github.com/takmirin/api/internal/modules/kas/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/pdf"
	"github.com/takmirin/api/internal/platform/testutil"
)

type tx struct {
	ID           string    `json:"id"`
	OccurredOn   string    `json:"occurred_on"`
	Type         string    `json:"type"`
	Category     string    `json:"category"`
	Amount       int64     `json:"amount"`
	Description  *string   `json:"description"`
	Source       string    `json:"source"`
	BalanceAfter int64     `json:"balance_after"`
	CreatedAt    time.Time `json:"created_at"`
}

type listResp struct {
	Data []tx `json:"data"`
	Meta struct {
		Total int `json:"total"`
	} `json:"meta"`
}

type oneResp struct {
	Data tx `json:"data"`
}

var (
	inCats  = []string{"infaq_jumat", "donasi", "zakat", "wakaf", "lainnya"}
	outCats = []string{"operasional", "listrik_air", "kebersihan", "honor", "kegiatan", "sosial"}
)

func day(offset int) string { return time.Now().AddDate(0, 0, -offset).Format("2006-01-02") }

func mustCreate(t *testing.T, c *testutil.Client, body map[string]any) tx {
	t.Helper()
	r := c.POST("/masjid/cash/transactions", body)
	require.Equal(t, 201, r.Code, r.Body.String())
	var o oneResp
	r.JSON(t, &o)
	return o.Data
}

func count(t *testing.T, env *testutil.Env, q string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), q, args...).Scan(&n))
	return n
}

// reference menghitung saldo berjalan secara independen: urut (occurred_on, created_at, id).
func reference(all []tx) map[string]int64 {
	s := append([]tx(nil), all...)
	sort.Slice(s, func(i, j int) bool {
		if s[i].OccurredOn != s[j].OccurredOn {
			return s[i].OccurredOn < s[j].OccurredOn
		}
		if !s[i].CreatedAt.Equal(s[j].CreatedAt) {
			return s[i].CreatedAt.Before(s[j].CreatedAt)
		}
		return s[i].ID < s[j].ID
	})
	out := map[string]int64{}
	var bal int64
	for _, x := range s {
		if x.Type == "in" {
			bal += x.Amount
		} else {
			bal -= x.Amount
		}
		out[x.ID] = bal
	}
	return out
}

func TestRunningBalanceRandomFiltersAndPages(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("bendahara")
	rng := rand.New(rand.NewSource(7))
	var all []tx
	for i := 0; i < 200; i++ {
		typ, cat := "in", inCats[rng.Intn(len(inCats))]
		if rng.Intn(100) < 45 {
			typ, cat = "out", outCats[rng.Intn(len(outCats))]
		}
		all = append(all, mustCreate(t, c, map[string]any{"occurred_on": day(rng.Intn(40)), "type": typ, "category": cat,
			"amount": 1000 * (1 + rng.Intn(500)), "description": fmt.Sprintf("trx %d", i)}))
	}
	ref := reference(all)
	for _, x := range all { // respons create sudah memuat saldo setelah transaksi (saat dibuat)
		require.NotZero(t, x.ID)
	}

	fetch := func(qs string) listResp {
		r := c.GET("/masjid/cash/transactions?" + qs)
		require.Equal(t, 200, r.Code, r.Body.String())
		var l listResp
		r.JSON(t, &l)
		for _, x := range l.Data {
			require.Equal(t, ref[x.ID], x.BalanceAfter, "saldo salah untuk %s (%s)", x.ID, qs)
		}
		return l
	}
	// semua halaman pada sort default (terbaru dulu): saldo benar di setiap halaman, urutan menurun
	seen := map[string]bool{}
	var prev string
	for page := 1; page <= 4; page++ {
		l := fetch(fmt.Sprintf("limit=50&page=%d", page))
		require.Equal(t, 200, l.Meta.Total)
		require.Len(t, l.Data, 50)
		for _, x := range l.Data {
			require.False(t, seen[x.ID])
			seen[x.ID] = true
			if prev != "" {
				require.GreaterOrEqual(t, prev, x.OccurredOn)
			}
			prev = x.OccurredOn
		}
	}
	require.Len(t, seen, 200)
	// filter acak
	for i := 0; i < 12; i++ {
		from, to := rng.Intn(40), rng.Intn(40)
		if from < to {
			from, to = to, from
		}
		qs := fmt.Sprintf("from=%s&to=%s&limit=100&sort=occurred_on", day(from), day(to))
		wantTotal := 0
		for _, x := range all {
			if x.OccurredOn >= day(from) && x.OccurredOn <= day(to) {
				wantTotal++
			}
		}
		if i%3 == 1 {
			qs += "&type=out"
			wantTotal = 0
			for _, x := range all {
				if x.OccurredOn >= day(from) && x.OccurredOn <= day(to) && x.Type == "out" {
					wantTotal++
				}
			}
		}
		l := fetch(qs)
		require.Equal(t, wantTotal, l.Meta.Total, qs)
		for j := 1; j < len(l.Data); j++ { // sort asc kronologis
			require.LessOrEqual(t, l.Data[j-1].OccurredOn, l.Data[j].OccurredOn)
		}
	}
	fetch("category=zakat&limit=100")
	fetch("q=trx%201&limit=100")
	fetch("sort=-amount&limit=30")
	fetch("sort=amount&limit=30&page=3")
	testutil.AssertProblem(t, c.GET("/masjid/cash/transactions?sort=hack"), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.GET("/masjid/cash/transactions?from=2026-05-02&to=2026-05-01"), 422, "VALIDATION_ERROR")

	// saldo akhir = jumlah bersih; ringkasan konsisten
	var net int64
	for _, x := range all {
		if x.Type == "in" {
			net += x.Amount
		} else {
			net -= x.Amount
		}
	}
	r := c.GET("/masjid/cash/summary")
	require.Equal(t, 200, r.Code)
	require.Contains(t, r.Body.String(), fmt.Sprintf(`"balance":%d`, net))
	require.Contains(t, r.Body.String(), `"month":"`+time.Now().Format("2006-01")+`"`)
}

func TestConcurrentWritesKeepBalanceConsistent(t *testing.T) {
	env := testutil.NewTestEnv(t)
	u := env.CreateUser("bendahara")
	svc := kas.NewService(env.Deps)
	ctx := pauth.WithClaims(context.Background(), pauth.Claims{UserID: u.ID, OrgID: env.OrgID, Role: "bendahara"})
	date := mustDate(t, day(1))

	const n = 40
	res := make([]kasapi.CashTransaction, n)
	var wg sync.WaitGroup
	var mu sync.Mutex
	var errs []error
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			req := kasapi.CreateCashTransactionRequest{OccurredOn: date, Type: "in", Category: "donasi", Amount: int64(1000 * (i + 1))}
			if i%3 == 0 {
				req.Type, req.Category = "out", "operasional"
				req.Amount = int64(100 * (i + 1))
			}
			out, err := svc.Create(ctx, pauth.Claims{UserID: u.ID, OrgID: env.OrgID, Role: "bendahara"}, req)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				errs = append(errs, err)
				return
			}
			res[i] = out
		}(i)
	}
	wg.Wait()
	require.Empty(t, errs)

	list, total, err := svc.List(ctx, env.OrgID, kasapi.ListCashTransactionsParams{Sort: strPtr("occurred_on")}, 1, 100)
	require.NoError(t, err)
	require.EqualValues(t, n, total)
	var bal int64
	byID := map[uuid.UUID]int64{}
	for _, x := range list { // urutan kronologis = urutan sisip; saldo berjalan tanpa celah/lompatan
		if x.Type == "in" {
			bal += x.Amount
		} else {
			bal -= x.Amount
		}
		require.Equal(t, bal, x.BalanceAfter)
		byID[x.Id] = x.BalanceAfter
	}
	for _, r := range res { // saldo yang dilaporkan saat tulis = saldo akhir pada daftar (tulis diserialkan)
		require.Equal(t, byID[r.Id], r.BalanceAfter)
	}
}

func strPtr(s string) *string { return &s }

func TestValidationRBACAuditAndIsolation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	bend, _ := env.LoginAs("bendahara")
	ketua, _ := env.LoginAs("ketua")
	sek, _ := env.LoginAs("sekretaris")
	angg, _ := env.LoginAs("anggota")
	anon := env.NewClient()

	base := func(extra map[string]any) map[string]any {
		b := map[string]any{"occurred_on": day(0), "type": "in", "category": "infaq_jumat", "amount": 50000}
		for k, v := range extra {
			b[k] = v
		}
		return b
	}
	// validasi
	testutil.AssertProblem(t, bend.POST("/masjid/cash/transactions", base(map[string]any{"category": "honor"})), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, bend.POST("/masjid/cash/transactions", base(map[string]any{"type": "out", "category": "zakat"})), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, bend.POST("/masjid/cash/transactions", base(map[string]any{"amount": 0})), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, bend.POST("/masjid/cash/transactions", base(map[string]any{"occurred_on": time.Now().AddDate(0, 0, 3).Format("2006-01-02")})), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, bend.POST("/masjid/cash/transactions", base(map[string]any{"attachment_file_id": uuid.NewString()})), 422, "VALIDATION_ERROR")
	require.Equal(t, 201, bend.POST("/masjid/cash/transactions", base(map[string]any{"occurred_on": time.Now().AddDate(0, 0, 1).Format("2006-01-02")})).Code)

	// RBAC: ketua baca saja; sekretaris/anggota/anon tanpa akses kas
	a := mustCreate(t, bend, base(nil))
	require.Equal(t, 200, ketua.GET("/masjid/cash/transactions").Code)
	require.Equal(t, 200, ketua.GET("/masjid/cash/reports?period=daily").Code)
	testutil.AssertProblem(t, ketua.POST("/masjid/cash/transactions", base(nil)), 403, "FORBIDDEN")
	testutil.AssertProblem(t, ketua.DELETE("/masjid/cash/transactions/"+a.ID), 403, "FORBIDDEN")
	for _, c := range []*testutil.Client{sek, angg} {
		testutil.AssertProblem(t, c.GET("/masjid/cash/transactions"), 403, "FORBIDDEN")
		testutil.AssertProblem(t, c.GET("/masjid/cash/summary"), 403, "FORBIDDEN")
		testutil.AssertProblem(t, c.GET("/masjid/cash/reports?period=daily"), 403, "FORBIDDEN")
		testutil.AssertProblem(t, c.POST("/masjid/cash/transactions", base(nil)), 403, "FORBIDDEN")
	}
	testutil.AssertProblem(t, anon.GET("/masjid/cash/transactions"), 401, "UNAUTHENTICATED")

	// ubah (pindah jenis butuh kategori sesuai) + audit nilai lama -> baru
	testutil.AssertProblem(t, bend.PATCH("/masjid/cash/transactions/"+a.ID, map[string]any{"type": "out"}), 422, "VALIDATION_ERROR")
	r := bend.PATCH("/masjid/cash/transactions/"+a.ID, map[string]any{"amount": 75000, "description": "  koreksi  "})
	require.Equal(t, 200, r.Code, r.Body.String())
	var up oneResp
	r.JSON(t, &up)
	require.EqualValues(t, 75000, up.Data.Amount)
	require.Equal(t, "koreksi", *up.Data.Description)
	var changes string
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT changes::text FROM audit_logs WHERE entity_type='cash_transaction' AND action='update'`).Scan(&changes))
	require.Contains(t, changes, `"amount"`)
	require.Contains(t, changes, `50000`)
	require.Contains(t, changes, `75000`)

	require.Equal(t, 204, bend.DELETE("/masjid/cash/transactions/"+a.ID).Code)
	testutil.AssertProblem(t, bend.GET("/masjid/cash/transactions/"+a.ID), 404, "NOT_FOUND")
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='cash_transaction' AND action='delete'`))
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM masjid_cash_transactions WHERE deleted_at IS NULL`))

	// transaksi sumber donasi tidak dapat diubah/dihapus langsung
	donID := uuid.New()
	var cashID uuid.UUID
	require.NoError(t, env.Pool.QueryRow(context.Background(), `INSERT INTO masjid_cash_transactions (org_id, occurred_on, type, category, amount, source) VALUES ($1, CURRENT_DATE, 'in', 'donasi', 1000, 'donation') RETURNING id`, env.OrgID).Scan(&cashID))
	_ = donID
	testutil.AssertProblem(t, bend.PATCH("/masjid/cash/transactions/"+cashID.String(), map[string]any{"amount": 5}), 409, "INVALID_STATE")
	testutil.AssertProblem(t, bend.DELETE("/masjid/cash/transactions/"+cashID.String()), 409, "INVALID_STATE")

	// isolasi org
	orgB := env.CreateOrg("org-b", "masjid")
	var idB uuid.UUID
	require.NoError(t, env.Pool.QueryRow(context.Background(), `INSERT INTO masjid_cash_transactions (org_id, occurred_on, type, category, amount) VALUES ($1, CURRENT_DATE, 'in', 'donasi', 999) RETURNING id`, orgB).Scan(&idB))
	testutil.AssertProblem(t, bend.GET("/masjid/cash/transactions/"+idB.String()), 404, "NOT_FOUND")
	testutil.AssertProblem(t, bend.PATCH("/masjid/cash/transactions/"+idB.String(), map[string]any{"amount": 5}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, bend.DELETE("/masjid/cash/transactions/"+idB.String()), 404, "NOT_FOUND")
	require.NotContains(t, bend.GET("/masjid/cash/transactions").Body.String(), idB.String())
	require.Contains(t, bend.GET("/masjid/cash/summary").Body.String(), `"balance":51000`) // hanya saldo org sendiri (50000 hari esok + 1000 donasi)

	// modul masjid OFF -> 404 MODULE_DISABLED
	_, err := env.Deps.Q.SetEnabledModules(context.Background(), db.SetEnabledModulesParams{OrgID: env.OrgID, EnabledModules: []string{}})
	require.NoError(t, err)
	env.Deps.Modules.Invalidate(env.OrgID)
	testutil.AssertProblem(t, bend.GET("/masjid/cash/transactions"), 404, "MODULE_DISABLED")
	testutil.AssertProblem(t, bend.GET("/masjid/cash/summary"), 404, "MODULE_DISABLED")
	_ = audit.Create
}

func mustDate(t *testing.T, s string) (d openapi_types.Date) {
	t.Helper()
	tm, err := time.Parse("2006-01-02", s)
	require.NoError(t, err)
	return openapi_types.Date{Time: tm}
}

type reportResp struct {
	Data struct {
		Period         string `json:"period"`
		From           string `json:"from"`
		To             string `json:"to"`
		OpeningBalance int64  `json:"opening_balance"`
		TotalIn        int64  `json:"total_in"`
		TotalOut       int64  `json:"total_out"`
		ClosingBalance int64  `json:"closing_balance"`
		ByCategory     []struct {
			Category string `json:"category"`
			Type     string `json:"type"`
			Total    int64  `json:"total"`
		} `json:"by_category"`
		Transactions []tx `json:"transactions"`
	} `json:"data"`
}

func TestReports(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("bendahara")
	mustCreate(t, c, map[string]any{"occurred_on": "2026-06-20", "type": "in", "category": "saldo_awal", "amount": 1000000})
	mustCreate(t, c, map[string]any{"occurred_on": "2026-06-30", "type": "out", "category": "operasional", "amount": 200000})
	mustCreate(t, c, map[string]any{"occurred_on": "2026-07-01", "type": "in", "category": "infaq_jumat", "amount": 500000})
	mustCreate(t, c, map[string]any{"occurred_on": "2026-07-15", "type": "in", "category": "zakat", "amount": 300000})
	mustCreate(t, c, map[string]any{"occurred_on": "2026-07-15", "type": "out", "category": "listrik_air", "amount": 150000})
	mustCreate(t, c, map[string]any{"occurred_on": "2026-07-31", "type": "out", "category": "honor", "amount": 100000})
	mustCreate(t, c, map[string]any{"occurred_on": "2026-08-01", "type": "in", "category": "wakaf", "amount": 999})

	get := func(qs string) reportResp {
		r := c.GET("/masjid/cash/reports?" + qs)
		require.Equal(t, 200, r.Code, r.Body.String())
		var rr reportResp
		r.JSON(t, &rr)
		d := rr.Data
		require.Equal(t, d.ClosingBalance, d.OpeningBalance+d.TotalIn-d.TotalOut, "invarian laporan "+qs)
		if len(d.Transactions) > 0 {
			require.Equal(t, d.ClosingBalance, d.Transactions[len(d.Transactions)-1].BalanceAfter, qs)
		}
		return rr
	}
	m := get("period=monthly&month=2026-07").Data
	require.Equal(t, "2026-07-01", m.From)
	require.Equal(t, "2026-07-31", m.To)
	require.EqualValues(t, 800000, m.OpeningBalance)
	require.EqualValues(t, 800000, m.TotalIn)
	require.EqualValues(t, 250000, m.TotalOut)
	require.EqualValues(t, 1350000, m.ClosingBalance)
	require.Len(t, m.Transactions, 4)
	require.Len(t, m.ByCategory, 4)
	require.Equal(t, "in", m.ByCategory[0].Type)

	d := get("period=daily&date=2026-07-15").Data
	require.EqualValues(t, 1000000+500000-200000, d.OpeningBalance)
	require.EqualValues(t, 300000, d.TotalIn)
	require.EqualValues(t, 150000, d.TotalOut)
	require.Len(t, d.Transactions, 2)

	e := get("period=monthly&month=2026-09").Data // periode kosong: saldo awal = akhir
	require.Equal(t, e.OpeningBalance, e.ClosingBalance)
	require.Empty(t, e.Transactions)

	testutil.AssertProblem(t, c.GET("/masjid/cash/reports?period=monthly&month=2026-13"), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, c.GET("/masjid/cash/reports?period=weekly"), 422, "VALIDATION_ERROR")

	// Ramadan: tanpa konfigurasi -> 404 dengan detail jelas
	r := c.GET("/masjid/cash/reports?period=ramadan&year=2027")
	testutil.AssertProblem(t, r, 404, "NOT_FOUND")
	require.Contains(t, r.Body.String(), "2027")
	_, err := env.Pool.Exec(context.Background(), `UPDATE organization_settings SET ramadan_ranges = '[{"year":2026,"start":"2026-07-10","end":"2026-07-20"}]' WHERE org_id=$1`, env.OrgID)
	require.NoError(t, err)
	rd := get("period=ramadan&year=2026").Data
	require.Equal(t, "2026-07-10", rd.From)
	require.EqualValues(t, 300000, rd.TotalIn)
	require.EqualValues(t, 150000, rd.TotalOut)
	testutil.AssertProblem(t, c.GET("/masjid/cash/reports?period=ramadan&year=2028"), 404, "NOT_FOUND")
}

func TestPublicReport(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("bendahara")
	anon := env.NewClient()
	mustCreate(t, c, map[string]any{"occurred_on": "2026-07-02", "type": "out", "category": "honor", "amount": 250000, "description": "Honor ustadz"})
	_, err := env.Pool.Exec(context.Background(), `INSERT INTO masjid_cash_transactions (org_id, occurred_on, type, category, amount, description, source) VALUES ($1,'2026-07-03','in','donasi',700000,'Donasi infaq dari Budi Santoso','donation')`, env.OrgID)
	require.NoError(t, err)

	testutil.AssertProblem(t, anon.GET("/public/al-hikmah/masjid/cash?month=2026-07"), 404, "NOT_FOUND") // default tidak dipublikasikan
	_, err = env.Pool.Exec(context.Background(), `UPDATE organization_settings SET masjid_cash_public = true WHERE org_id=$1`, env.OrgID)
	require.NoError(t, err)
	r := anon.GET("/public/al-hikmah/masjid/cash?month=2026-07")
	require.Equal(t, 200, r.Code, r.Body.String())
	body := r.Body.String()
	require.NotContains(t, body, "Budi")
	require.NotContains(t, body, "attachment")
	require.Contains(t, body, "Donasi dari Hamba Allah")
	require.Contains(t, body, "Honor ustadz")
	require.Contains(t, body, `"total_in":700000`)
	require.Contains(t, body, `"closing_balance":450000`)
	require.Contains(t, r.Header().Get("Cache-Control"), "max-age=60")
	testutil.AssertProblem(t, anon.GET("/public/nope/masjid/cash"), 404, "NOT_FOUND")
	env.CreateOrg("org-off") // tanpa modul masjid
	testutil.AssertProblem(t, anon.GET("/public/org-off/masjid/cash"), 404, "MODULE_DISABLED")
}

// ---- PDF ----

var (
	streamRe = regexp.MustCompile(`(?s)stream\r?\n(.*?)\r?\nendstream`)
	bfcharRe = regexp.MustCompile(`<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]{4})>`)
)

// toUnicodeRunes: code point yang dipetakan CMap ToUnicode font tertanam (bukti teks benar-benar dirender).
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
		for _, e := range regexp.MustCompile(`<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]{4})>`).FindAllSubmatch(b, -1) {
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

func TestReportHTMLAndPDF(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, bendUser := env.LoginAs("bendahara")
	ketua := env.CreateUser("ketua")
	env.CreateUser("ketua") // ketua kedua: yang paling awal dibuat yang dipakai
	sek, _ := env.LoginAs("sekretaris")
	ctx := context.Background()
	_, err := env.Pool.Exec(ctx, `UPDATE users SET full_name='H. Ahmad Ketua' WHERE id=$1`, ketua.ID)
	require.NoError(t, err)
	_, err = env.Pool.Exec(ctx, `UPDATE users SET full_name='Siti Bendahara' WHERE id=$1`, bendUser.ID)
	require.NoError(t, err)

	// tanda tangan ketua = PNG kecil
	png := []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\xff\xff?\x00\x05\xfe\x02\xfe\xa7\x9a\xa0\xa0\x00\x00\x00\x00IEND\xaeB`\x82")
	f, err := env.Deps.Q.InsertFile(ctx, db.InsertFileParams{OrgID: env.OrgID, StorageKey: "t/" + uuid.NewString(), OriginalName: "ttd.png", MimeType: "image/png", SizeBytes: int64(len(png)), Sha256: "x", Purpose: "signature"})
	require.NoError(t, err)
	_, _, err = env.Deps.Storage.Put(ctx, f.StorageKey, bytes.NewReader(png))
	require.NoError(t, err)
	_, err = env.Pool.Exec(ctx, `UPDATE users SET signature_file_id=$1 WHERE id=$2`, f.ID, ketua.ID)
	require.NoError(t, err)

	for i := 0; i < 90; i++ {
		typ, cat := "in", "infaq_jumat"
		if i%4 == 3 {
			typ, cat = "out", "operasional"
		}
		mustCreate(t, c, map[string]any{"occurred_on": fmt.Sprintf("2026-07-%02d", 1+i%28), "type": typ, "category": cat, "amount": 1500000, "description": fmt.Sprintf("Transaksi %d", i)})
	}

	mustCreate(t, c, map[string]any{"occurred_on": "2026-07-28", "type": "in", "category": "lainnya", "amount": 1500000, "description": "<script>x</script>"})
	html, err := kas.NewService(env.Deps).ReportHTMLForTest(ctx, env.OrgID, "monthly", "2026-07")
	require.NoError(t, err)
	require.Contains(t, html, "Rp 1.500.000")
	require.Contains(t, html, "LAPORAN KEUANGAN KAS")
	require.Contains(t, html, "1 Juli 2026 s.d. 31 Juli 2026")
	require.Contains(t, html, "H. Ahmad Ketua")
	require.Contains(t, html, "Siti Bendahara")
	require.Contains(t, html, ">Ketua<")
	require.Contains(t, html, ">Bendahara<")
	require.Contains(t, html, "data:image/png;base64,") // gambar TTD ketua
	require.NotContains(t, html, "Transaksi <b>")       // HTML pengguna di-escape
	require.Contains(t, html, "Rekap Pemasukan per Kategori")
	require.Contains(t, html, "Dicetak pada")

	testutil.AssertProblem(t, sek.GET("/masjid/cash/reports/pdf?period=monthly&month=2026-07"), 403, "FORBIDDEN")
	if os.Getenv("CHROME_BIN") == "" {
		t.Skip("CHROME_BIN kosong: bagian PDF dilewati")
	}
	r := c.GET("/masjid/cash/reports/pdf?period=monthly&month=2026-07")
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Equal(t, "application/pdf", r.Header().Get("Content-Type"))
	require.Contains(t, r.Header().Get("Content-Disposition"), "laporan-kas-monthly-2026-07.pdf")
	b := r.Body.Bytes()
	require.True(t, bytes.HasPrefix(b, []byte("%PDF-")))
	if dir := os.Getenv("SAMPLES_DIR"); dir != "" { // sampel untuk docs/samples (dibuat ulang lewat skrip)
		require.NoError(t, os.WriteFile(dir+"/laporan-kas-bulanan.pdf", b, 0o644))
	}
	pages, err := pdf.PageCount(b)
	require.NoError(t, err)
	require.Greater(t, pages, 1, "tabel 90 baris harus membelah ke beberapa halaman")
	got := toUnicodeRunes(t, b)
	for _, ch := range "Rp Saldo Ketua Bendahara LAPORAN KEUANGAN Ahmad Siti" {
		if ch != ' ' {
			require.True(t, got[ch], "glyph %q tidak ada di PDF", string(ch))
		}
	}
	// Ramadan tanpa konfigurasi pada PDF pun 404
	testutil.AssertProblem(t, c.GET("/masjid/cash/reports/pdf?period=ramadan&year=2031"), 404, "NOT_FOUND")
	_ = strings.TrimSpace
}
