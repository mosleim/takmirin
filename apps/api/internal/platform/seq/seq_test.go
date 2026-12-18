package seq_test

import (
	"context"
	"sort"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/seq"
	"github.com/takmirin/api/internal/platform/testutil"
)

func TestFormatNumber(t *testing.T) {
	c := seq.NumberCtx{Code: "SK", OrgShort: "MAH", Date: time.Date(2026, 7, 5, 0, 0, 0, 0, time.UTC)}
	got, err := seq.FormatNumber("{NOMOR:3}/{KODE}/{ORG}/{BULAN_ROMAWI}/{TAHUN}", 7, c)
	require.NoError(t, err)
	require.Equal(t, "007/SK/MAH/VII/2026", got)
	got, err = seq.FormatNumber("{NOMOR}-{BULAN}", 12, c)
	require.NoError(t, err)
	require.Equal(t, "12-7", got)

	for _, bad := range []string{"{KODE}/{TAHUN}", "{NOMOR}/{FOO}", "{NOMOR", "{NOMOR}}", "{KODE:3}{NOMOR}", "{NOMOR:0}", ""} {
		_, err := seq.FormatNumber(bad, 1, c)
		require.Error(t, err, bad)
	}
}

func TestPeriodAndScopeKey(t *testing.T) {
	d := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC)
	require.Equal(t, "2026", seq.PeriodKey("yearly", d))
	require.Equal(t, "2026-03", seq.PeriodKey("monthly", d))
	require.Equal(t, "all", seq.PeriodKey("never", d))
	require.Equal(t, "letter_out", seq.ScopeKey("global", "letter_out", "SK"))
	require.Equal(t, "letter_out:SK", seq.ScopeKey("per_code", "letter_out", "sk"))
}

func TestNextConcurrentUniqueNoGaps(t *testing.T) {
	env := testutil.NewTestEnv(t)
	const n = 100
	var mu sync.Mutex
	var got []int
	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			ctx := context.Background()
			tx, err := env.Pool.Begin(ctx)
			if err != nil {
				t.Error(err)
				return
			}
			v, err := seq.Next(ctx, tx, env.OrgID, "letter_out", "2026")
			if err != nil || tx.Commit(ctx) != nil {
				t.Error("next/commit gagal", err)
				return
			}
			mu.Lock()
			got = append(got, v)
			mu.Unlock()
		}()
	}
	wg.Wait()
	sort.Ints(got)
	require.Len(t, got, n)
	for i, v := range got {
		require.Equal(t, i+1, v)
	}
}

func TestNextRollbackLeavesNoGap(t *testing.T) {
	env := testutil.NewTestEnv(t)
	ctx := context.Background()
	tx, _ := env.Pool.Begin(ctx)
	v, err := seq.Next(ctx, tx, env.OrgID, "s", "p")
	require.NoError(t, err)
	require.Equal(t, 1, v)
	require.NoError(t, tx.Rollback(ctx))
	var tx2 pgx.Tx
	tx2, _ = env.Pool.Begin(ctx)
	v, err = seq.Next(ctx, tx2, env.OrgID, "s", "p")
	require.NoError(t, err)
	require.Equal(t, 1, v)
	require.NoError(t, tx2.Commit(ctx))
}
