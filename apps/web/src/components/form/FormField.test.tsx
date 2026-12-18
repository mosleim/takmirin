import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { Input } from '@/components/ui/Input'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { ApiError } from '@/lib/api-mutator'
import { FormField } from './FormField'

function Demo() {
  const form = useZodForm(z.object({ email: z.string() }), { defaultValues: { email: '' } })
  return (
    <form
      onSubmit={form.handleSubmit(() =>
        applyApiErrors(form, new ApiError({ status: 422, errors: [{ field: 'email', message: 'Email sudah dipakai' }] })),
      )}
    >
      <FormField label="Email" error={form.formState.errors.email?.message}>
        <Input {...form.register('email')} />
      </FormField>
      <button>Kirim</button>
    </form>
  )
}

describe('FormField', () => {
  it('label terhubung ke input dan error dari applyApiErrors tampil', async () => {
    render(<Demo />)
    await userEvent.click(screen.getByRole('button', { name: 'Kirim' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Email sudah dipakai'))
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })
})
