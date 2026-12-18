package donors

import (
	"context"
	"encoding/base64"
	"fmt"
	"html"
	"io"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/pdf"
)

const maxImageBytes = 1 << 20

var monthsID = []string{"Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"}

func fmtDateID(t time.Time) string {
	return fmt.Sprintf("%d %s %d", t.Day(), monthsID[t.Month()-1], t.Year())
}

func rupiah(n int64) string {
	s := strconv.FormatInt(n, 10)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(r)
	}
	return "Rp " + b.String()
}

func capitalize(s string) string {
	if s == "" {
		return s
	}
	return strings.ToUpper(s[:1]) + s[1:]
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

func imgMime(b []byte) string {
	if len(b) > 3 && b[0] == 0xFF && b[1] == 0xD8 {
		return "image/jpeg"
	}
	return "image/png"
}

const receiptCSS = `<style>
.kw{font-size:11pt}.kw h1{font-size:14pt;text-align:center;margin:0}.kw .no{text-align:center;margin:0 0 10px}
.kw table{border-collapse:collapse;width:100%}.kw td{border:0;padding:3px 4px;vertical-align:top}.kw td:first-child{width:28%}
.kw .amt{border:1px solid #000;padding:6px 10px;font-weight:bold;font-size:13pt;display:inline-block;margin-top:8px}
.kw .foot{display:flex;justify-content:space-between;align-items:flex-end;margin-top:10px;page-break-inside:avoid}
.kw .sig{text-align:center;min-width:200px}.kw .sigimg{height:60px;display:flex;align-items:flex-end;justify-content:center}.kw .sigimg img{max-height:60px;max-width:170px}
.kw .signame{border-top:1px solid #000;margin-top:2px;padding-top:2px;font-weight:bold}.kw .doa{font-style:italic}
</style>`

// receiptHTML menyusun HTML kwitansi (nama donatur asli). Hanya untuk donasi received.
func (s *Service) receiptHTML(ctx context.Context, orgID uuid.UUID, d db.MasjidDonation) (string, error) {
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
	esc := html.EscapeString
	var name string
	var img []byte
	if u, err := s.d.Q.GetFirstActiveUserByRole(ctx, db.GetFirstActiveUserByRoleParams{OrgID: orgID, Role: "bendahara"}); err == nil {
		name, img = u.FullName, s.readFile(ctx, orgID, u.SignatureFileID)
	}
	var b strings.Builder
	b.WriteString(receiptCSS + `<div class="kw"><h1>KWITANSI</h1><p class="no">Nomor: ` + esc(deref(d.ReceiptNo)) + `</p><table><tbody>`)
	row := func(k, v string) { b.WriteString(`<tr><td>` + k + `</td><td>: ` + v + `</td></tr>`) }
	row("Telah terima dari", esc(d.DonorName))
	row("Uang sejumlah", esc(capitalize(terbilang(d.Amount)))+" rupiah")
	row("Untuk", esc(purposeLabels[d.Purpose]))
	row("Tanggal diterima", fmtDateID(d.ReceivedOn.Time))
	b.WriteString(`</tbody></table><div class="amt">` + rupiah(d.Amount) + `</div>`)
	b.WriteString(`<div class="foot"><div class="doa">Jazakumullah khairan</div><div class="sig"><div>Bendahara</div><div class="sigimg">`)
	if len(img) > 0 {
		b.WriteString(`<img alt="" src="data:` + imgMime(img) + `;base64,` + base64.StdEncoding.EncodeToString(img) + `">`)
	}
	b.WriteString(`</div><div class="signame">`)
	if name != "" {
		b.WriteString(esc(name))
	} else {
		b.WriteString("&nbsp;")
	}
	b.WriteString(`</div></div></div></div>`)
	return pdf.LetterLayout(pdf.OrgInfo{Name: org.Name, Address: org.Address}, st.KopLines, logo, b.String()), nil
}

// ReceiptPDF kwitansi A5 landscape (nama & nominal asli); hanya donasi received.
func (s *Service) ReceiptPDF(ctx context.Context, orgID, id uuid.UUID) ([]byte, string, error) {
	d, err := s.d.Q.GetDonation(ctx, db.GetDonationParams{OrgID: orgID, ID: id})
	if err != nil {
		return nil, "", err
	}
	if d.Status != statusReceived {
		return nil, "", httpx.InvalidState("Kwitansi hanya tersedia untuk donasi yang sudah diterima")
	}
	doc, err := s.receiptHTML(ctx, orgID, d)
	if err != nil {
		return nil, "", err
	}
	data, err := s.d.PDF.HTMLToPDF(ctx, doc, pdf.Options{PageSize: "A5", Landscape: true, Margins: pdf.Margins{Top: 1, Right: 1.5, Bottom: 1, Left: 1.5}})
	if err != nil {
		return nil, "", fmt.Errorf("donors: render kwitansi: %w", err)
	}
	return data, "kwitansi-" + strings.NewReplacer("/", "-", " ", "-").Replace(deref(d.ReceiptNo)) + ".pdf", nil
}
