// Package storage: penyimpanan blob di balik interface Store (implementasi disk lokal).
package storage

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
)

// ErrNotFound blob tidak ada.
var ErrNotFound = errors.New("storage: blob tidak ditemukan")

// Store menyimpan blob berdasarkan kunci.
type Store interface {
	Put(ctx context.Context, key string, r io.Reader) (size int64, sha256hex string, err error)
	Open(ctx context.Context, key string) (io.ReadCloser, error)
	Delete(ctx context.Context, key string) error
}

// NewKey membuat kunci `{org}/{yyyy}/{uuid}`.
func NewKey(orgID uuid.UUID, now time.Time) string {
	return fmt.Sprintf("%s/%04d/%s", orgID, now.Year(), uuid.NewString())
}

// Disk implementasi Store di direktori lokal.
type Disk struct{ root string }

// NewDisk membuat Disk; direktori dibuat bila belum ada.
func NewDisk(root string) (*Disk, error) {
	abs, err := filepath.Abs(root)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(abs, 0o750); err != nil {
		return nil, err
	}
	return &Disk{root: abs}, nil
}

// path memetakan kunci ke path absolut; menolak traversal, path absolut, dan segmen kosong/"..".
func (d *Disk) path(key string) (string, error) {
	if key == "" || strings.ContainsAny(key, "\\\x00") || strings.HasPrefix(key, "/") {
		return "", fmt.Errorf("storage: kunci tidak valid")
	}
	for _, seg := range strings.Split(key, "/") {
		if seg == "" || seg == "." || seg == ".." {
			return "", fmt.Errorf("storage: kunci tidak valid")
		}
	}
	p := filepath.Join(d.root, filepath.FromSlash(key))
	if !strings.HasPrefix(p, d.root+string(filepath.Separator)) {
		return "", fmt.Errorf("storage: kunci keluar dari root")
	}
	return p, nil
}

// Put menulis atomik (file sementara lalu rename) sambil menghitung ukuran & SHA-256.
func (d *Disk) Put(_ context.Context, key string, r io.Reader) (int64, string, error) {
	p, err := d.path(key)
	if err != nil {
		return 0, "", err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
		return 0, "", err
	}
	tmp, err := os.CreateTemp(filepath.Dir(p), ".put-*")
	if err != nil {
		return 0, "", err
	}
	defer os.Remove(tmp.Name()) //nolint:errcheck // sudah direname bila sukses
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(tmp, h), r)
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return 0, "", err
	}
	if err := os.Chmod(tmp.Name(), 0o640); err != nil {
		return 0, "", err
	}
	if err := os.Rename(tmp.Name(), p); err != nil {
		return 0, "", err
	}
	return n, hex.EncodeToString(h.Sum(nil)), nil
}

// Open membuka blob; ErrNotFound bila tidak ada.
func (d *Disk) Open(_ context.Context, key string) (io.ReadCloser, error) {
	p, err := d.path(key)
	if err != nil {
		return nil, err
	}
	f, err := os.Open(p)
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNotFound
	}
	return f, err
}

// Delete menghapus blob; tidak error bila sudah tidak ada.
func (d *Disk) Delete(_ context.Context, key string) error {
	p, err := d.path(key)
	if err != nil {
		return err
	}
	if err := os.Remove(p); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}
