package signup

import (
	"context"
	"time"

	"github.com/takmirin/api/internal/app"
	"github.com/takmirin/api/internal/platform/worker"
)

// CleanupJob menghapus (soft delete) permintaan kedaluwarsa dan membuang hash sandi yang tidak diperlukan
// lagi. Barisnya sendiri tidak dihapus permanen, dan hash baru dibuang setelah baris keluar dari jendela
// batas pendaftaran 24 jam.
func CleanupJob(d *app.Deps) worker.Job {
	return worker.Job{Name: "signup.cleanup", Every: time.Hour, Run: func(ctx context.Context, now time.Time) error {
		if _, err := d.Q.ExpireSignups(ctx, now); err != nil {
			return err
		}
		_, err := d.Q.PurgeSignupPasswords(ctx, now)
		return err
	}}
}
