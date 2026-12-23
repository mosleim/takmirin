import { ArrowLeft, Link2Off } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { AuthShell, FormAlert, PasswordInput } from '@/components/more/AuthShell'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { errorMessage } from '@/components/ui/ErrorState'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useZodForm } from '@/form/useZodForm'
import { useReset } from '@/hooks/usePasswordReset'
import { ApiError } from '@/lib/api-mutator'

const schema = z
  .object({
    password: z.string().min(12, 'Sandi minimal 12 karakter').max(128, 'Sandi maksimal 128 karakter'),
    confirm: z.string().min(1, 'Ulangi sandi baru'),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Konfirmasi sandi tidak sama' })

// sama dengan maxLength token di kontrak; yang lebih panjang pasti tautan rusak
const MAX_TOKEN = 200

const backToLogin = (
  <Link to="/login" className="mt-5 flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-primary">
    <ArrowLeft aria-hidden className="size-4" />
    Kembali ke halaman masuk
  </Link>
)

function InvalidLink() {
  return (
    <AuthShell>
      <Card className="mb-6 animate-rise p-5 text-center [animation-delay:80ms] lg:p-8 lg:shadow-md">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-danger-soft text-danger-text">
          <Link2Off aria-hidden className="size-7" />
        </span>
        <h2 className="mt-4 text-xl font-bold">Tautan tidak berlaku</h2>
        <p className="mt-1 text-sm text-muted">
          Tautan sudah dipakai, kedaluwarsa, atau digantikan tautan yang lebih baru.
        </p>
        {backToLogin}
      </Card>
      <StickyActionBar className="mt-auto lg:mt-6">
        <Link
          to="/lupa-sandi"
          className="flex min-h-(--size-btn-lg) w-full items-center justify-center rounded-md bg-primary px-4 text-base font-semibold text-on-primary shadow-sm hover:bg-primary-hover"
        >
          Minta tautan baru
        </Link>
      </StickyActionBar>
    </AuthShell>
  )
}

function ResetForm({ token, onInvalid }: { token: string; onInvalid: () => void }) {
  const navigate = useNavigate()
  const reset = useReset()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useZodForm(schema, { defaultValues: { password: '', confirm: '' } })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setFormError(null)
    try {
      await reset.mutateAsync({ data: { token, password } })
      await navigate('/login', { replace: true })
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0
      if (status === 409) onInvalid()
      // detail 422 berasal dari validator skema (bahasa Inggris), jangan ditampilkan
      else if (status === 422) setFormError('Sandi belum bisa disimpan. Periksa isian, atau minta tautan baru.')
      else setFormError(errorMessage(err))
    }
  })

  return (
    <AuthShell>
      <Card className="mb-6 animate-rise p-5 [animation-delay:80ms] lg:p-8 lg:shadow-md">
        <h2 className="text-xl font-bold">Atur sandi baru</h2>
        <p className="mt-1 text-sm text-muted">Setelah disimpan, semua perangkat harus masuk ulang.</p>

        <form id="reset-form" onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
          {formError && <FormAlert>{formError}</FormAlert>}
          <FormField label="Sandi baru" hint="Minimal 12 karakter." error={errors.password?.message}>
            {(a11y) => (
              <PasswordInput {...a11y} toggleLabel="sandi" autoComplete="new-password" {...form.register('password')} />
            )}
          </FormField>
          <FormField label="Ulangi sandi baru" error={errors.confirm?.message}>
            {(a11y) => (
              <PasswordInput {...a11y} toggleLabel="ulangan sandi" autoComplete="new-password" {...form.register('confirm')} />
            )}
          </FormField>
        </form>
        {backToLogin}
      </Card>

      <StickyActionBar className="mt-auto lg:mt-6">
        <Button type="submit" form="reset-form" size="lg" block loading={reset.isPending}>
          Simpan sandi baru
        </Button>
      </StickyActionBar>
    </AuthShell>
  )
}

export function Component() {
  const [params] = useSearchParams()
  const token = params.get('token')
  // token yang ditolak server diingat per nilainya, agar tautan lain di rute yang sama tetap bisa dipakai
  const [rejected, setRejected] = useState<string | null>(null)
  if (!token || token.length > MAX_TOKEN || token === rejected) return <InvalidLink />
  return <ResetForm key={token} token={token} onInvalid={() => setRejected(token)} />
}
