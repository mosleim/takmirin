package donors

import (
	"context"
	"time"

	"github.com/google/uuid"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/donors/api"
)

// Terbilang, MaskDonation, MaskDonor membuka fungsi murni untuk tes eksternal.
func Terbilang(n int64) string { return terbilang(n) }

func MaskDonation(role string, d api.Donation) api.Donation { return maskDonation(role, d) }

func MaskDonor(role string, d api.Donor) api.Donor { return maskDonor(role, d) }

// RunPlans membuka job donasi rutin dengan jam palsu; ReceiptHTMLForTest membuka HTML kwitansi.
func (s *Service) RunPlansForTest(ctx context.Context, now time.Time) error {
	return s.RunPlans(ctx, now)
}

func (s *Service) ReceiptHTMLForTest(ctx context.Context, orgID, id uuid.UUID) (string, error) {
	d, err := s.d.Q.GetDonation(ctx, db.GetDonationParams{OrgID: orgID, ID: id})
	if err != nil {
		return "", err
	}
	return s.receiptHTML(ctx, orgID, d)
}
