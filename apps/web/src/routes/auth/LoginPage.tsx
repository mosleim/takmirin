import { Globe } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { AuthShell, FormAlert, PasswordInput } from '@/components/more/AuthShell'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useLogin } from '@/hooks/useAuth'
import { useAuthConfig } from '@/hooks/usePasswordReset'
import { useDefaultPublicSlug } from '@/hooks/usePublicSite'
import { safeNext } from '@/lib/guards'
import { ApiError } from '@/lib/api-mutator'
import { errorMessage } from '@/components/ui/ErrorState'

const schema = z.object({
  email: z.string().min(1, 'Email wajib diisi').email('Email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
})

export function Component() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const login = useLogin()
  const hasPublicSite = !!useDefaultPublicSlug()
  const { passwordReset } = useAuthConfig()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useZodForm(schema, { defaultValues: { email: '', password: '' } })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await login.mutateAsync({ data: values })
      await navigate(safeNext(params.get('next')), { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.errors.length > 0) applyApiErrors(form, err)
      else setFormError(errorMessage(err))
    }
  })

  return (
    <AuthShell>
      <Card className="mb-6 animate-rise p-5 [animation-delay:80ms] lg:p-8 lg:shadow-md">
        <h2 className="text-xl font-bold">Masuk</h2>
        <p className="mt-1 text-sm text-muted">Gunakan akun yang diberikan oleh pengurus.</p>

        <form id="login-form" onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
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
          <FormField label="Kata sandi" error={errors.password?.message}>
            {(a11y) => <PasswordInput {...a11y} autoComplete="current-password" {...form.register('password')} />}
          </FormField>
        </form>

        {passwordReset && (
          <Link to="/lupa-sandi" className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-primary">
            Lupa sandi?
          </Link>
        )}

        {hasPublicSite && (
          <Link
            to="/"
            className="mt-2 flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-primary"
          >
            <Globe aria-hidden className="size-4" />
            Lihat website publik
          </Link>
        )}
      </Card>

      <StickyActionBar className="mt-auto lg:mt-6">
        <Button type="submit" form="login-form" size="lg" block loading={login.isPending}>
          Masuk
        </Button>
      </StickyActionBar>
    </AuthShell>
  )
}
