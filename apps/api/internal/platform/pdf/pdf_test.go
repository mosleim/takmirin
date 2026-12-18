package pdf_test

import (
	"bytes"
	"compress/zlib"
	"context"
	"io"
	"os"
	"regexp"
	"strconv"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/pdf"
)

func TestRenderMergeQR(t *testing.T) {
	if os.Getenv("CHROME_BIN") == "" {
		t.Skip("CHROME_BIN kosong")
	}
	r := pdf.New(os.Getenv("CHROME_BIN"))
	body := `<h1>Surat Undangan</h1><p>Biaya Rp 1.500.000, Jl. Mawar. Bapak/Ibu yang kami hormati.</p>`
	doc := pdf.LetterLayout(pdf.OrgInfo{Name: "Masjid Al-Hikmah"}, []string{"MASJID AL-HIKMAH", "Jl. Merdeka No. 1"}, nil, body)
	out, err := r.HTMLToPDF(context.Background(), pdf.Watermark(doc, "DRAFT"), pdf.Options{PageSize: "A4", Footer: "Al-Hikmah"})
	require.NoError(t, err)
	require.True(t, bytes.HasPrefix(out, []byte("%PDF-")))
	n, err := pdf.PageCount(out)
	require.NoError(t, err)
	require.Equal(t, 1, n)

	// Teks benar-benar dirender: peta ToUnicode font tertanam memuat huruf dari teks sumber, termasuk "Rp".
	got := toUnicodeRunes(t, out)
	for _, r := range "Rp Surat Undangan Biaya Jl. Mawar Bapak/Ibu" {
		if r != ' ' {
			require.True(t, got[r], "glyph untuk %q tidak ada di PDF", string(r))
		}
	}

	merged, err := pdf.Merge(context.Background(), bytes.NewReader(out), bytes.NewReader(out))
	require.NoError(t, err)
	n, err = pdf.PageCount(merged)
	require.NoError(t, err)
	require.Equal(t, 2, n)

	qr, err := pdf.QRPNG("https://takmirin.test/verifikasi/ABC", 128)
	require.NoError(t, err)
	require.True(t, bytes.HasPrefix(qr, []byte("\x89PNG")))
}

var (
	streamRe = regexp.MustCompile(`(?s)stream\r?\n(.*?)\r?\nendstream`)
	bfcharRe = regexp.MustCompile(`<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]{4})>`)
)

// toUnicodeRunes mengumpulkan semua code point yang dipetakan oleh CMap ToUnicode di PDF.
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
		// bfrange: <lo> <hi> <uni> -> ambil seluruh rentang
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
