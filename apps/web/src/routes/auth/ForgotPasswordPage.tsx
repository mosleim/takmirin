import { ArrowLeft, MailCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { AuthShell, FormAlert } from '@/components/more/AuthShell'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { errorMessage } from '@/components/ui/ErrorState'
import { Input } from '@/components/ui/Input'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useForgot } from '@/hooks/usePasswordReset'
import { ApiError } from '@/lib/api-mutator'

const schema = z.object({
  email: z.string().trim().min(1, 'Email wajib diisi').email('Email tidak valid').max(254, 'Email terlalu panjang'),
})

export function Component() {
  const forgot = useForgot()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useZodForm(schema, { defaultValues: { email: '' } })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await forgot.mutateAsync({ data: values })
    } catch (err) {
      if (err instanceof ApiError && err.errors.length > 0) applyApiErrors(form, err)
      else setFormError(errorMessage(err))
    }
  })

  return (
    <AuthShell>
      <Card className="mb-6 animate-rise p-5 [animation-delay:80ms] lg:p-8 lg:shadow-md">
        <h2 className="text-xl font-bold">Lupa sandi</h2>

        {forgot.isSuccess ? (
          <div role="status" className="mt-4 flex items-start gap-3 rounded-md bg-primary-soft p-3">
            <MailCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
            <div className="min-w-0 text-sm">
              <p className="font-semibold">Bila email itu terdaftar, tautan sudah kami kirim.</p>
              <p className="mt-1 text-muted">Tautan berlaku 1 jam. Periksa juga folder spam.</p>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              Masukkan email akun Anda. Kami kirim tautan untuk membuat sandi baru.
            </p>
            <form id="forgot-form" onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
              {formError && <FormAlert>{formError}</FormAlert>}
              <FormField label="Email" error={errors.email?.message}>
                <Input
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  placeholder="nama@organisasi.id"
                  {...form.register('email')}
                />
              </FormField>
            </form>
          </>
        )}

        <Link to="/login" className="mt-5 flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-primary">
          <ArrowLeft aria-hidden className="size-4" />
          Kembali ke halaman masuk
        </Link>
      </Card>

      {!forgot.isSuccess && (
        <StickyActionBar className="mt-auto lg:mt-6">
          <Button type="submit" form="forgot-form" size="lg" block loading={forgot.isPending}>
            Kirim tautan
          </Button>
        </StickyActionBar>
      )}
    </AuthShell>
  )
}
