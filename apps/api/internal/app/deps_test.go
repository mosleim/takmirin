package app

import (
	"testing"

	"github.com/rs/zerolog"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/config"
	"github.com/takmirin/api/internal/platform/mail"
)

func TestNewDepsMailSender(t *testing.T) {
	for _, tc := range []struct {
		env, key string
		logged   bool
	}{{"dev", "log", true}, {"production", "log", false}, {"dev", "re_x", false}} {
		d, err := NewDeps(config.Config{AppEnv: tc.env, ResendAPIKey: tc.key, MailFrom: "a@x.test", StorageDir: t.TempDir()}, nil, zerolog.Nop(), nil)
		require.NoError(t, err)
		require.NotNil(t, d.Mail)
		_, logged := d.Mail.Sender.(mail.LogSender)
		assert.Equal(t, tc.logged, logged, "%s %s", tc.env, tc.key)
	}
	d, err := NewDeps(config.Config{ResendAPIKey: "re_x", StorageDir: t.TempDir()}, nil, zerolog.Nop(), nil)
	require.NoError(t, err)
	assert.Nil(t, d.Mail)
}
