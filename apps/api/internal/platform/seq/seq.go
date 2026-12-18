// Package seq: penomoran atomik (counter per org/scope/periode) dan pemformat nomor surat.
package seq

import (
	"context"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Next menaikkan counter secara atomik dan mengembalikan nilai baru. Kunci baris bertahan sampai
// transaksi pemanggil commit, sehingga rollback tidak meninggalkan nomor bolong.
func Next(ctx context.Context, tx pgx.Tx, orgID uuid.UUID, scopeKey, periodKey string) (int, error) {
	var v int
	err := tx.QueryRow(ctx, `
INSERT INTO letter_number_counters (org_id, scope_key, period_key, last_value)
VALUES ($1, $2, $3, 1)
ON CONFLICT (org_id, scope_key, period_key)
DO UPDATE SET last_value = letter_number_counters.last_value + 1
RETURNING last_value`, orgID, scopeKey, periodKey).Scan(&v)
	if err != nil {
		return 0, fmt.Errorf("seq: next: %w", err)
	}
	return v, nil
}

// NumberCtx data pengisi token format nomor.
type NumberCtx struct {
	Code     string // {KODE}: kode klasifikasi surat
	OrgShort string // {ORG}: singkatan organisasi
	Date     time.Time
}

var tokenRe = regexp.MustCompile(`\{([A-Z_]+)(?::(\d+))?\}`)

var romans = []string{"I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"}

// FormatNumber mengisi format dengan token {NOMOR}, {NOMOR:N} (zero-pad N digit), {KODE}, {ORG},
// {BULAN_ROMAWI}, {BULAN}, {TAHUN}. Format wajib memuat {NOMOR}; token tak dikenal atau kurung tak berpasangan -> error.
func FormatNumber(format string, seq int, c NumberCtx) (string, error) {
	hasNomor := false
	var ferr error
	out := tokenRe.ReplaceAllStringFunc(format, func(tok string) string {
		m := tokenRe.FindStringSubmatch(tok)
		name, arg := m[1], m[2]
		if arg != "" && name != "NOMOR" {
			ferr = fmt.Errorf("token {%s} tidak menerima argumen", name)
			return ""
		}
		switch name {
		case "NOMOR":
			hasNomor = true
			if arg == "" {
				return strconv.Itoa(seq)
			}
			n, _ := strconv.Atoi(arg)
			if n < 1 || n > 9 {
				ferr = fmt.Errorf("lebar {NOMOR:N} harus 1-9")
				return ""
			}
			return fmt.Sprintf("%0*d", n, seq)
		case "KODE":
			return c.Code
		case "ORG":
			return c.OrgShort
		case "BULAN_ROMAWI":
			return romans[c.Date.Month()-1]
		case "BULAN":
			return strconv.Itoa(int(c.Date.Month()))
		case "TAHUN":
			return strconv.Itoa(c.Date.Year())
		}
		ferr = fmt.Errorf("token {%s} tidak dikenal", name)
		return ""
	})
	if ferr != nil {
		return "", ferr
	}
	if strings.ContainsAny(out, "{}") {
		return "", fmt.Errorf("format memuat kurung kurawal yang tidak valid")
	}
	if !hasNomor {
		return "", fmt.Errorf("format wajib memuat {NOMOR}")
	}
	return out, nil
}

// PeriodKey kunci periode counter: yearly "2026", monthly "2026-07", never "all".
func PeriodKey(reset string, t time.Time) string {
	switch reset {
	case "monthly":
		return t.Format("2006-01")
	case "never":
		return "all"
	default:
		return strconv.Itoa(t.Year())
	}
}

// ScopeKey kunci cakupan counter: global -> base; per_code -> base:code.
func ScopeKey(scope, base, code string) string {
	if scope == "per_code" {
		return base + ":" + strings.ToUpper(code)
	}
	return base
}
