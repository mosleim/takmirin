package kas

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	openapi_types "github.com/oapi-codegen/runtime/types"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/kas/api"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/pdf"
)

const (
	maxReportRows = 20000
	maxImageBytes = 1 << 20
	publicDonor   = "Donasi dari Hamba Allah"
)

var monthsID = []string{"Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"}

var categoryLabels = map[string]string{
	"infaq_jumat": "Infaq Jumat", "donasi": "Donasi", "zakat": "Zakat", "wakaf": "Wakaf", "saldo_awal": "Saldo Awal", "lainnya": "Lainnya",
	"operasional": "Operasional", "listrik_air": "Listrik & Air", "kebersihan": "Kebersihan", "honor": "Honor", "kegiatan": "Kegiatan",
	"pembangunan": "Pembangunan", "sosial": "Sosial",
}

type reportQuery struct {
	Period api.CashReportPeriod
	Date   *openapi_types.Date
	Month  *string
	Year   *int
}

type reportRange struct {
	period   api.CashReportPeriod
	from, to time.Time
	label    string
}

type reportData struct {
	rng                       reportRange
	opening, in, out, closing int64
	byCat                     []db.CashTotalsByCategoryRow
	txs                       []db.ListCashTransactionsRow
}

func fmtDateID(t time.Time) string {
	return fmt.Sprintf("%d %s %d", t.Day(), monthsID[t.Month()-1], t.Year())
}

func rupiah(n int64) string {
	neg := n < 0
	if neg {
		n = -n
	}
	s := strconv.FormatInt(n, 10)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(r)
	}
	if neg {
		return "-Rp " + b.String()
	}
	return "Rp " + b.String()
}

// resolveRange menentukan rentang laporan; Ramadan memakai ramadan_ranges org (404 bila tahun belum diatur).
func (s *Service) resolveRange(ctx context.Context, orgID uuid.UUID, loc *time.Location, rq reportQuery) (reportRange, error) {
	now := today(loc)
	switch rq.Period {
	case api.Daily:
		d := now
		if rq.Date != nil {
			d = rq.Date.Time
		}
		return reportRange{period: rq.Period, from: d, to: d, label: d.Format("2006-01-02")}, nil
	case api.Monthly:
		start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
		if rq.Month != nil {
			m, err := time.Parse("2006-01", *rq.Month)
			if err != nil {
				return reportRange{}, fieldErr("month", "Format bulan harus YYYY-MM")
			}
			start = m
		}
		return reportRange{period: rq.Period, from: start, to: start.AddDate(0, 1, -1), label: start.Format("2006-01")}, nil
	case api.Ramadan:
		year := now.Year()
		if rq.Year != nil {
			year = *rq.Year
		}
		st, err := s.d.Q.GetOrganizationSettings(ctx, orgID)
		if err != nil {
			return reportRange{}, err
		}
		var ranges []struct {
			Year  int    `json:"year"`
			Start string `json:"start"`
			End   string `json:"end"`
		}
		if len(st.RamadanRanges) > 0 {
			if err := json.Unmarshal(st.RamadanRanges, &ranges); err != nil {
				return reportRange{}, err
			}
		}
		for _, r := range ranges {
			if r.Year != year {
				continue
			}
			from, e1 := time.Parse("2006-01-02", r.Start)
			to, e2 := time.Parse("2006-01-02", r.End)
			if e1 != nil || e2 != nil {
				break
			}
			return reportRange{period: rq.Period, from: from, to: to, label: strconv.Itoa(year)}, nil
		}
		return reportRange{}, httpx.NotFound(fmt.Sprintf("Rentang Ramadan %d belum diatur di pengaturan organisasi", year))
	}
	return reportRange{}, fieldErr("period", "Periode tidak valid")
}

// compute membaca saldo awal, transaksi, dan rekap dalam satu snapshot (repeatable read) agar invarian terjaga.
func (s *Service) compute(ctx context.Context, orgID uuid.UUID, rng reportRange) (reportData, error) {
	tx, err := s.d.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return reportData{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.d.Q.WithTx(tx)
	d := reportData{rng: rng}
	if d.opening, err = q.CashBalanceBefore(ctx, db.CashBalanceBeforeParams{OrgID: orgID, Before: pgDate(rng.from)}); err != nil {
		return d, err
	}
	if d.txs, err = q.ListCashTransactions(ctx, db.ListCashTransactionsParams{OrgID: orgID, FromDate: pgDate(rng.from), ToDate: pgDate(rng.to),
		Sort: "occurred_on", RowLimit: maxReportRows}); err != nil {
		return d, err
	}
	if len(d.txs) >= maxReportRows {
		return d, fieldErr("period", "Terlalu banyak transaksi pada periode ini; persempit periode laporan")
	}
	if d.byCat, err = q.CashTotalsByCategory(ctx, db.CashTotalsByCategoryParams{OrgID: orgID, FromDate: pgDate(rng.from), ToDate: pgDate(rng.to)}); err != nil {
		return d, err
	}
	for _, c := range d.byCat {
		if c.Type == typeIn {
			d.in += c.Total
		} else {
			d.out += c.Total
		}
	}
	d.closing = d.opening + d.in - d.out
	return d, nil
}

func (s *Service) load(ctx context.Context, orgID uuid.UUID, rq reportQuery) (reportData, error) {
	rng, err := s.resolveRange(ctx, orgID, orgLoc(ctx, s.d.Q, orgID), rq)
	if err != nil {
		return reportData{}, err
	}
	return s.compute(ctx, orgID, rng)
}

func totals(d reportData) []api.CashCategoryTotal {
	out := make([]api.CashCategoryTotal, len(d.byCat))
	for i, c := range d.byCat {
		out[i] = api.CashCategoryTotal{Category: api.CashCategory(c.Category), Total: c.Total, Type: api.CashType(c.Type)}
	}
	return out
}

// Report laporan kas internal (kas:report).
func (s *Service) Report(ctx context.Context, orgID uuid.UUID, rq reportQuery) (api.CashReport, error) {
	d, err := s.load(ctx, orgID, rq)
	if err != nil {
		return api.CashReport{}, err
	}
	txs := make([]api.CashTransaction, len(d.txs))
	for i, r := range d.txs {
		txs[i] = toCash(r)
	}
	return api.CashReport{Period: d.rng.period, From: openapi_types.Date{Time: d.rng.from}, To: openapi_types.Date{Time: d.rng.to},
		OpeningBalance: d.opening, TotalIn: d.in, TotalOut: d.out, ClosingBalance: d.closing, ByCategory: totals(d), Transactions: txs}, nil
}

// PublicReport laporan publik: 404 bila tidak dipublikasikan; tanpa lampiran dan tanpa nama donatur.
func (s *Service) PublicReport(ctx context.Context, orgSlug string, rq reportQuery) (api.PublicCashReport, error) {
	o, err := s.d.Q.GetPublicOrgBySlug(ctx, orgSlug)
	if err != nil {
		return api.PublicCashReport{}, err
	}
	if !slices.Contains(o.EnabledModules, "masjid") {
		return api.PublicCashReport{}, httpx.ModuleDisabled("masjid")
	}
	if !o.MasjidCashPublic {
		return api.PublicCashReport{}, httpx.NotFound("Laporan kas tidak dipublikasikan")
	}
	d, err := s.load(ctx, o.ID, rq)
	if err != nil {
		return api.PublicCashReport{}, err
	}
	txs := make([]api.PublicCashTransaction, len(d.txs))
	for i, r := range d.txs {
		desc := ptrNonEmpty(r.Description)
		if r.Source == sourceDonate {
			v := publicDonor
			desc = &v
		}
		txs[i] = api.PublicCashTransaction{Amount: r.Amount, Category: api.CashCategory(r.Category), Description: desc,
			OccurredOn: openapi_types.Date{Time: r.OccurredOn.Time}, Type: api.CashType(r.Type)}
	}
	return api.PublicCashReport{Period: d.rng.period, From: openapi_types.Date{Time: d.rng.from}, To: openapi_types.Date{Time: d.rng.to},
		OpeningBalance: d.opening, TotalIn: d.in, TotalOut: d.out, ClosingBalance: d.closing, ByCategory: totals(d), Transactions: txs}, nil
}

// ---- PDF ----

type signer struct {
	name string
	img  []byte
}

func (s *Service) readFile(ctx context.Context, orgID uuid.UUID, id *uuid.UUID) []byte {
	if id == nil {
		return nil
	}
	f, err := s.d.Q.GetFile(ctx, db.GetFileParams{OrgID: orgID, ID: *id})
	if err != nil {
		return nil
	}
	rc, err := s.d.Storage.Open(ctx, f.StorageKey)
	if err != nil {
		return nil
	}
	defer rc.Close()
	b, err := io.ReadAll(io.LimitReader(rc, maxImageBytes))
	if err != nil {
		return nil
	}
	return b
}

func (s *Service) signerByRole(ctx context.Context, orgID uuid.UUID, role string) signer {
	u, err := s.d.Q.GetFirstActiveUserByRole(ctx, db.GetFirstActiveUserByRoleParams{OrgID: orgID, Role: role})
	if err != nil {
		return signer{}
	}
	return signer{name: u.FullName, img: s.readFile(ctx, orgID, u.SignatureFileID)}
}

func imgMime(b []byte) string {
	if len(b) > 3 && b[0] == 0xFF && b[1] == 0xD8 {
		return "image/jpeg"
	}
	return "image/png"
}

func signBlock(role string, sg signer) string {
	var b strings.Builder
	b.WriteString(`<div class="sig"><div>` + html.EscapeString(role) + `</div><div class="sigimg">`)
	if len(sg.img) > 0 {
		b.WriteString(`<img alt="" src="data:` + imgMime(sg.img) + `;base64,` + base64.StdEncoding.EncodeToString(sg.img) + `">`)
	}
	b.WriteString(`</div><div class="signame">`)
	if sg.name != "" {
		b.WriteString(html.EscapeString(sg.name))
	} else {
		b.WriteString("&nbsp;")
	}
	b.WriteString(`</div></div>`)
	return b.String()
}

const reportCSS = `<style>
.rep{font-size:10pt}.rep h1{font-size:14pt;text-align:center;margin:0 0 2px}.rep .per{text-align:center;margin:0 0 12px}
.rep table{width:100%;border-collapse:collapse;margin:6px 0 12px}.rep th,.rep td{border:1px solid #000;padding:3px 5px;vertical-align:top}
.rep th{background:#eee}.rep thead{display:table-header-group}.rep tr{page-break-inside:avoid}.rep .r{text-align:right;white-space:nowrap}
.rep h2{font-size:11pt;margin:10px 0 2px}.rep .sum td:first-child{width:50%}
.sigs{display:flex;justify-content:space-around;margin-top:24px;page-break-inside:avoid}.sig{text-align:center;min-width:200px}
.sigimg{height:70px;display:flex;align-items:flex-end;justify-content:center;border-bottom:0}.sigimg img{max-height:70px;max-width:180px}
.signame{border-top:1px solid #000;margin-top:2px;padding-top:2px;font-weight:bold}.printed{margin-top:16px;text-align:right}
</style>`

func catTable(title string, rows []db.CashTotalsByCategoryRow, typ string) string {
	var b strings.Builder
	var sum int64
	b.WriteString(`<h2>` + title + `</h2><table><thead><tr><th>Kategori</th><th>Jumlah</th></tr></thead><tbody>`)
	n := 0
	for _, r := range rows {
		if r.Type != typ {
			continue
		}
		n++
		sum += r.Total
		b.WriteString(`<tr><td>` + html.EscapeString(categoryLabels[r.Category]) + `</td><td class="r">` + rupiah(r.Total) + `</td></tr>`)
	}
	if n == 0 {
		b.WriteString(`<tr><td colspan="2">Tidak ada transaksi</td></tr>`)
	}
	b.WriteString(`<tr><th>Total</th><th class="r">` + rupiah(sum) + `</th></tr></tbody></table>`)
	return b.String()
}

func periodTitle(rng reportRange) string {
	switch rng.period {
	case api.Daily:
		return "Harian: " + fmtDateID(rng.from)
	case api.Ramadan:
		return fmt.Sprintf("Ramadan %s: %s s.d. %s", rng.label, fmtDateID(rng.from), fmtDateID(rng.to))
	}
	return fmt.Sprintf("Bulanan: %s s.d. %s", fmtDateID(rng.from), fmtDateID(rng.to))
}

// reportHTML menyusun HTML laporan lengkap (kop, ringkasan, tabel transaksi, rekap kategori, tanda tangan).
func (s *Service) reportHTML(ctx context.Context, orgID uuid.UUID, d reportData) (string, error) {
	org, err := s.d.Q.GetOrganization(ctx, orgID)
	if err != nil {
		return "", err
	}
	st, err := s.d.Q.GetOrganizationSettings(ctx, orgID)
	if err != nil {
		return "", err
	}
	var logo []byte
	if st.KopShowLogo {
		logo = s.readFile(ctx, orgID, st.LogoFileID)
	}
	loc := orgLoc(ctx, s.d.Q, orgID)
	esc := html.EscapeString
	var b strings.Builder
	b.WriteString(reportCSS + `<div class="rep"><h1>LAPORAN KEUANGAN KAS</h1><p class="per">` + esc(periodTitle(d.rng)) + `</p>`)
	b.WriteString(`<table class="sum"><tbody>`)
	for _, r := range [][2]string{{"Saldo awal", rupiah(d.opening)}, {"Total pemasukan", rupiah(d.in)}, {"Total pengeluaran", rupiah(d.out)}, {"Saldo akhir", rupiah(d.closing)}} {
		b.WriteString(`<tr><td>` + r[0] + `</td><td class="r">` + r[1] + `</td></tr>`)
	}
	b.WriteString(`</tbody></table><h2>Rincian Transaksi</h2><table><thead><tr><th>No</th><th>Tanggal</th><th>Kategori</th><th>Keterangan</th><th>Masuk</th><th>Keluar</th><th>Saldo</th></tr></thead><tbody>`)
	if len(d.txs) == 0 {
		b.WriteString(`<tr><td colspan="7">Tidak ada transaksi pada periode ini</td></tr>`)
	}
	for i, r := range d.txs {
		in, out := "", ""
		if r.Type == typeIn {
			in = rupiah(r.Amount)
		} else {
			out = rupiah(r.Amount)
		}
		fmt.Fprintf(&b, `<tr><td>%d</td><td>%s</td><td>%s</td><td>%s</td><td class="r">%s</td><td class="r">%s</td><td class="r">%s</td></tr>`,
			i+1, r.OccurredOn.Time.Format("02-01-2006"), esc(categoryLabels[r.Category]), esc(r.Description), in, out, rupiah(r.BalanceAfter))
	}
	b.WriteString(`</tbody></table>`)
	b.WriteString(catTable("Rekap Pemasukan per Kategori", d.byCat, typeIn))
	b.WriteString(catTable("Rekap Pengeluaran per Kategori", d.byCat, typeOut))
	ketua, bendahara := s.signerByRole(ctx, orgID, "ketua"), s.signerByRole(ctx, orgID, "bendahara")
	b.WriteString(`<div class="sigs">` + signBlock("Ketua", ketua) + signBlock("Bendahara", bendahara) + `</div>`)
	now := time.Now().In(loc)
	b.WriteString(`<div class="printed">Dicetak pada ` + fmtDateID(now) + `, ` + now.Format("15.04 MST") + `</div></div>`)
	return pdf.LetterLayout(pdf.OrgInfo{Name: org.Name, Address: org.Address}, st.KopLines, logo, b.String()), nil
}

// ReportPDF membuat PDF laporan (A4) dan nama berkasnya.
func (s *Service) ReportPDF(ctx context.Context, orgID uuid.UUID, rq reportQuery) ([]byte, string, error) {
	d, err := s.load(ctx, orgID, rq)
	if err != nil {
		return nil, "", err
	}
	doc, err := s.reportHTML(ctx, orgID, d)
	if err != nil {
		return nil, "", err
	}
	data, err := s.d.PDF.HTMLToPDF(ctx, doc, pdf.Options{PageSize: "A4", Margins: pdf.Margins{Top: 1.8, Right: 1.8, Bottom: 2, Left: 1.8}, Footer: "Laporan Kas"})
	if err != nil {
		if errors.Is(err, context.Canceled) {
			return nil, "", err
		}
		return nil, "", fmt.Errorf("kas: render laporan: %w", err)
	}
	return data, fmt.Sprintf("laporan-kas-%s-%s.pdf", d.rng.period, d.rng.label), nil
}
