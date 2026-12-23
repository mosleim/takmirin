package testutil

import (
	"context"
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/mail"
)

func TestMailOptions(t *testing.T) {
	off := NewTestEnv(t)
	assert.Nil(t, off.Deps.Mail)

	on := NewTestEnv(t, WithMail())
	require.NotNil(t, on.Deps.Mail)
	assert.False(t, on.Deps.Cfg.SignupEnabled())
	on.Deps.Mail.Go(mail.Message{To: "a@b.test"})
	on.Deps.Mail.Wait()
	require.Len(t, on.Mail.Sent, 1)
	on.Mail.Fail = errors.New("mati")
	require.Error(t, on.Deps.Mail.Sender.Send(context.Background(), mail.Message{}))
	assert.Len(t, on.Mail.Sent, 1)

	signup := NewTestEnv(t, WithBaseDomain("induk.test"), WithSignup("https://depan.test"))
	assert.True(t, signup.Deps.Cfg.SignupEnabled())
	assert.True(t, signup.Deps.Cfg.MailEnabled())
	assert.Equal(t, 50, signup.Deps.Cfg.SignupDailyLimit)
}
