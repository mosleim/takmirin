package kas

import (
	"context"

	"github.com/google/uuid"

	"github.com/takmirin/api/internal/modules/kas/api"
)

// ReportHTMLForTest membuka HTML laporan untuk tes eksternal.
func (s *Service) ReportHTMLForTest(ctx context.Context, orgID uuid.UUID, p api.CashReportPeriod, month string) (string, error) {
	d, err := s.load(ctx, orgID, reportQuery{Period: p, Month: &month})
	if err != nil {
		return "", err
	}
	return s.reportHTML(ctx, orgID, d)
}
