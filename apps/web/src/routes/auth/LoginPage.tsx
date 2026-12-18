import { useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { useLogin } from '@/hooks/useAuth'
import { useZodForm } from '@/form/useZodForm'
import { applyApiErrors } from '@/form/applyApiErrors'
import { safeNext } from '@/lib/guards'

const schema = z.object({
  email: z.string().min(1, 'Email wajib diisi').email('Email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
})

// PLACEHOLDER fungsional (tugas 05-core): 05-ui mengganti tampilan; logika submit tetap.
export function Component() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const login = useLogin()
  const form = useZodForm(schema, { defaultValues: { email: '', password: '' } })

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await login.mutateAsync({ data: values })
      await navigate(safeNext(params.get('next')), { replace: true })
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <main className="mx-auto max-w-sm p-4">
      <h1 className="text-xl font-semibold">Masuk</h1>
      <p className="text-sm text-neutral-600">Halaman masuk belum dibuat (placeholder).</p>
      <form onSubmit={onSubmit} className="mt-4 space-y-3" noValidate>
        <div>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            className="block w-full border"
            {...form.register('email')}
          />
          <p role="alert">{form.formState.errors.email?.message}</p>
        </div>
        <div>
          <label htmlFor="password">Kata sandi</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            className="block w-full border"
            {...form.register('password')}
          />
          <p role="alert">{form.formState.errors.password?.message}</p>
        </div>
        <button type="submit" disabled={login.isPending}>
          Masuk
        </button>
      </form>
    </main>
  )
}
