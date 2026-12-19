import { CircleAlert, Eye, EyeOff, Globe } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { BrandMark, StarPattern } from '@/components/more/BrandMark'
import { FormField } from '@/components/form'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useLogin } from '@/hooks/useAuth'
import { safeNext } from '@/lib/guards'
import { ApiError } from '@/lib/api-mutator'
import { errorMessage } from '@/components/ui/ErrorState'

const schema = z.object({
  email: z.string().min(1, 'Email wajib diisi').email('Email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
})

// Slug organisasi bawaan saat build (VITE_DEFAULT_ORG_SLUG); kosong = tautan situs publik disembunyikan (image generik).
const DEFAULT_SLUG = (import.meta.env.VITE_DEFAULT_ORG_SLUG as string | undefined) ?? ''
const PUBLIC_SITE = DEFAULT_SLUG ? `/p/${DEFAULT_SLUG}` : ''

export function Component() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const login = useLogin()
  const [showPassword, setShowPassword] = useState(false)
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
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-2">
      <section className="relative isolate overflow-hidden bg-primary-800 text-primary-100 bg-[radial-gradient(circle_at_15%_0%,var(--color-primary-600),transparent_55%),radial-gradient(circle_at_100%_100%,var(--color-primary-950),transparent_60%)] px-6 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-24 lg:flex lg:min-h-dvh lg:flex-col lg:justify-center lg:px-16 lg:pb-10">
        <StarPattern className="text-primary-300 opacity-[0.12]" />
        <div className="relative animate-rise">
          <BrandMark className="size-14" />
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-white">Takmirin</h1>
          <p className="mt-2 max-w-xs text-base text-primary-100">
            Surat, dokumen, dan kegiatan masjid dalam satu tempat yang tenang dan tertata.
          </p>
        </div>
      </section>

      <main className="relative z-10 -mt-16 flex flex-1 flex-col px-4 lg:mt-0 lg:items-center lg:justify-center lg:px-10">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col lg:flex-none">
          <Card className="mb-6 animate-rise p-5 [animation-delay:80ms] lg:p-8 lg:shadow-md">
            <h2 className="text-xl font-bold">Masuk</h2>
            <p className="mt-1 text-sm text-muted">Gunakan akun yang diberikan oleh pengurus.</p>

            <form id="login-form" onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md bg-danger-soft p-3 text-sm font-medium text-danger-text"
                >
                  <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {formError}
                </div>
              )}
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
                {(a11y) => (
                <div className="relative">
                  <Input
                    {...a11y}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    className="pr-12"
                    {...form.register('password')}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute top-1/2 right-0 grid size-11 -translate-y-1/2 place-items-center text-subtle"
                  >
                    {showPassword ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
                  </button>
                </div>
                )}
              </FormField>
            </form>

            {PUBLIC_SITE && (
              <Link
                to={PUBLIC_SITE}
                className="mt-5 flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-primary"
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
        </div>
      </main>
    </div>
  )
}
