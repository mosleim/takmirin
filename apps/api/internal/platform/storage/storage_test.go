package storage_test

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/storage"
)

func TestDiskPutOpenDelete(t *testing.T) {
	d, err := storage.NewDisk(t.TempDir())
	require.NoError(t, err)
	ctx := context.Background()
	key := storage.NewKey(uuid.New(), time.Now())

	n, sum, err := d.Put(ctx, key, strings.NewReader("halo takmirin"))
	require.NoError(t, err)
	want := sha256.Sum256([]byte("halo takmirin"))
	require.EqualValues(t, 13, n)
	require.Equal(t, hex.EncodeToString(want[:]), sum)

	rc, err := d.Open(ctx, key)
	require.NoError(t, err)
	b, _ := io.ReadAll(rc)
	_ = rc.Close()
	require.Equal(t, "halo takmirin", string(b))

	require.NoError(t, d.Delete(ctx, key))
	_, err = d.Open(ctx, key)
	require.ErrorIs(t, err, storage.ErrNotFound)
	require.NoError(t, d.Delete(ctx, key))
}

func TestDiskRejectsTraversal(t *testing.T) {
	d, err := storage.NewDisk(t.TempDir())
	require.NoError(t, err)
	ctx := context.Background()
	for _, k := range []string{"../x", "a/../../x", "/etc/passwd", "a//b", "", "a/./b", `a\b`} {
		_, _, err := d.Put(ctx, k, strings.NewReader("x"))
		require.Error(t, err, k)
		_, err = d.Open(ctx, k)
		require.Error(t, err, k)
		require.Error(t, d.Delete(ctx, k), k)
	}
}
