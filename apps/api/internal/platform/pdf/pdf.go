// Package pdf: HTML->PDF (chromedp), merge (pdfcpu), QR PNG, dan tata letak surat berkop.
package pdf

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"html"
	"io"
	"strings"
	"time"

	"github.com/chromedp/cdproto/page"
	"github.com/chromedp/chromedp"
	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/skip2/go-qrcode"
)

func init() {
	// pdfcpu menulis konfigurasi ke direktori user; di container read-only/tanpa HOME itu gagal.
	api.DisableConfigDir()
}

const (
	maxConcurrent = 2
	renderTimeout = 20 * time.Second
)

// Options opsi cetak. Margins dalam cm; nol -> default 2,5 cm (surat).
type Options struct {
	PageSize  string // "A4" (default) | "A5"
	Landscape bool
	Margins   Margins
	Footer    string // teks footer (tengah); kosong = tanpa footer
}

// Margins margin halaman dalam cm.
type Margins struct{ Top, Right, Bottom, Left float64 }

// Renderer merender PDF lewat Chromium; dibatasi maksimal 2 render bersamaan.
type Renderer struct {
	chromeBin string
	sem       chan struct{}
}

// New membuat Renderer. chromeBin kosong -> chromedp mencari sendiri.
func New(chromeBin string) *Renderer {
	return &Renderer{chromeBin: chromeBin, sem: make(chan struct{}, maxConcurrent)}
}

// HTMLToPDF merender html menjadi PDF. Timeout 20 detik; antre bila 2 render sedang berjalan.
func (r *Renderer) HTMLToPDF(ctx context.Context, htmlDoc string, opts Options) ([]byte, error) {
	select {
	case r.sem <- struct{}{}:
		defer func() { <-r.sem }()
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	ctx, cancel := context.WithTimeout(ctx, renderTimeout)
	defer cancel()

	allocOpts := append([]chromedp.ExecAllocatorOption{}, chromedp.DefaultExecAllocatorOptions[:]...)
	allocOpts = append(allocOpts,
		chromedp.Flag("headless", "new"),
		chromedp.Flag("no-sandbox", true),
		chromedp.Flag("disable-gpu", true),
		chromedp.Flag("disable-dev-shm-usage", true),
	)
	if r.chromeBin != "" {
		allocOpts = append(allocOpts, chromedp.ExecPath(r.chromeBin))
	}
	actx, acancel := chromedp.NewExecAllocator(ctx, allocOpts...)
	defer acancel()
	cctx, ccancel := chromedp.NewContext(actx)
	defer ccancel()

	w, h := 8.27, 11.69 // A4 (inci)
	if opts.PageSize == "A5" {
		w, h = 5.83, 8.27
	}
	m := opts.Margins
	if m == (Margins{}) {
		m = Margins{2.5, 2.5, 2.5, 2.5}
	}
	const cm = 1 / 2.54
	var out []byte
	err := chromedp.Run(cctx,
		chromedp.Navigate("about:blank"),
		chromedp.ActionFunc(func(ctx context.Context) error {
			tree, err := page.GetFrameTree().Do(ctx)
			if err != nil {
				return err
			}
			return page.SetDocumentContent(tree.Frame.ID, htmlDoc).Do(ctx)
		}),
		chromedp.ActionFunc(func(ctx context.Context) error {
			p := page.PrintToPDF().
				WithPrintBackground(true).WithPreferCSSPageSize(false).
				WithLandscape(opts.Landscape).WithPaperWidth(w).WithPaperHeight(h).
				WithMarginTop(m.Top * cm).WithMarginRight(m.Right * cm).WithMarginBottom(m.Bottom * cm).WithMarginLeft(m.Left * cm)
			if opts.Footer != "" {
				p = p.WithDisplayHeaderFooter(true).
					WithHeaderTemplate(`<span></span>`).
					WithFooterTemplate(`<div style="font-size:9px;width:100%;text-align:center;font-family:'Liberation Serif',serif">` +
						html.EscapeString(opts.Footer) + ` &middot; <span class="pageNumber"></span>/<span class="totalPages"></span></div>`)
			}
			b, _, err := p.Do(ctx)
			out = b
			return err
		}),
	)
	if err != nil {
		return nil, fmt.Errorf("pdf: render: %w", err)
	}
	return out, nil
}

// Merge menggabungkan beberapa PDF berurutan menjadi satu.
func Merge(_ context.Context, files ...io.Reader) ([]byte, error) {
	if len(files) == 0 {
		return nil, fmt.Errorf("pdf: tidak ada berkas untuk digabung")
	}
	rs := make([]io.ReadSeeker, 0, len(files))
	for _, f := range files {
		b, err := io.ReadAll(f)
		if err != nil {
			return nil, err
		}
		rs = append(rs, bytes.NewReader(b))
	}
	var buf bytes.Buffer
	if err := api.MergeRaw(rs, &buf, false, model.NewDefaultConfiguration()); err != nil {
		return nil, fmt.Errorf("pdf: merge: %w", err)
	}
	return buf.Bytes(), nil
}

// PageCount jumlah halaman sebuah PDF.
func PageCount(b []byte) (int, error) {
	return api.PageCount(bytes.NewReader(b), model.NewDefaultConfiguration())
}

// QRPNG membuat QR code PNG (size dalam piksel).
func QRPNG(text string, size int) ([]byte, error) {
	return qrcode.Encode(text, qrcode.Medium, size)
}

// OrgInfo data organisasi untuk kop surat.
type OrgInfo struct {
	Name    string
	Address string
}

// layoutCSS blok tata letak editor (tabel ber-data-layout): tanpa garis, lebar kolom per jenis. Selektor anak
// (>) agar tabel biasa, termasuk yang bersarang di dalam blok, tetap bergaris. Baris kosong (<p></p>) diberi spasi
// agar tidak menyusut di PDF; baris tanda tangan tidak terbelah antarhalaman.
const layoutCSS = `table[data-layout]{width:100%;table-layout:fixed}
table[data-layout]>*>tr>*{border:0;padding-left:0;vertical-align:top}
table[data-layout]>*>tr>*>p{margin:0}
table[data-layout]>*>tr>*>p:empty::before{content:"\00a0"}
table[data-layout="baris"]>*>tr>:first-child{width:3.5cm}
table[data-layout="baris"]>*>tr>:nth-child(2){width:.5cm}
table[data-layout="kepala"]>*>tr>:first-child{width:60%}
table[data-layout="ttd"]>*>tr>*{text-align:center}
table[data-layout="ttd"]>*>tr{break-inside:avoid}
`

// LetterLayout membungkus bodyHTML dengan kop surat: logo kiri, baris kop di tengah, garis ganda di bawah.
// Font Liberation Serif 12pt. logo boleh nil (kop tanpa logo). Margin halaman diatur lewat Options saat render.
func LetterLayout(org OrgInfo, kopLines []string, logo []byte, bodyHTML string) string {
	var b strings.Builder
	b.WriteString(`<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
body{font-family:'Liberation Serif','Times New Roman',serif;font-size:12pt;line-height:1.4;margin:0}
.kop{display:flex;align-items:center;gap:16px;border-bottom:4px double #000;padding-bottom:8px;margin-bottom:16px}
.kop img{width:80px;height:80px;object-fit:contain}
.kop .t{flex:1;text-align:center}
.kop .t div{margin:0}.kop .t .n{font-size:16pt;font-weight:bold}
table{border-collapse:collapse}td,th{border:1px solid #000;padding:2px 6px}
` + layoutCSS + `</style></head><body>`)
	b.WriteString(`<div class="kop">`)
	if len(logo) > 0 {
		b.WriteString(`<img alt="" src="data:` + sniffImage(logo) + `;base64,` + base64.StdEncoding.EncodeToString(logo) + `">`)
	}
	b.WriteString(`<div class="t">`)
	lines := kopLines
	if len(lines) == 0 {
		lines = []string{org.Name, org.Address}
	}
	for i, l := range lines {
		if strings.TrimSpace(l) == "" {
			continue
		}
		cls := ""
		if i == 0 {
			cls = ` class="n"`
		}
		b.WriteString(`<div` + cls + `>` + html.EscapeString(l) + `</div>`)
	}
	b.WriteString(`</div></div>`)
	b.WriteString(bodyHTML)
	b.WriteString(`</body></html>`)
	return b.String()
}

func sniffImage(b []byte) string {
	if len(b) > 3 && b[0] == 0xFF && b[1] == 0xD8 {
		return "image/jpeg"
	}
	return "image/png"
}

// Watermark menyisipkan teks watermark diagonal di atas seluruh halaman (mis. "DRAFT").
func Watermark(htmlDoc, text string) string {
	wm := `<div style="position:fixed;top:40%;left:0;width:100%;text-align:center;font-size:96pt;color:rgba(0,0,0,.08);transform:rotate(-30deg);z-index:-1;pointer-events:none">` +
		html.EscapeString(text) + `</div>`
	if i := strings.LastIndex(htmlDoc, "</body>"); i >= 0 {
		return htmlDoc[:i] + wm + htmlDoc[i:]
	}
	return htmlDoc + wm
}
