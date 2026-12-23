package lettersout

import "context"

// SetPDFRenderer mengganti perender PDF agar tes dapat memeriksa HTML yang dicetak.
func (s *Service) SetPDFRenderer(f func(ctx context.Context, htmlDoc string) ([]byte, error)) {
	s.toPDF = f
}
