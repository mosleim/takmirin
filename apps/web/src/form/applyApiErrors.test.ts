import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ApiError } from '@/lib/api-mutator'
import { applyApiErrors } from './applyApiErrors'
import { useZodForm } from './useZodForm'

const toastError = vi.fn()
vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }))

const schema = z.object({ email: z.string().email(), name: z.string().min(1) })
const setup = () =>
  renderHook(() => useZodForm(schema, { defaultValues: { email: '', name: '' } })).result.current

beforeEach(() => toastError.mockReset())

describe('applyApiErrors', () => {
  it('memetakan errors[] ke field dan toast untuk error tanpa field', () => {
    const form = setup()
    const err = new ApiError({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: [
        { field: 'email', message: 'Email sudah dipakai' },
        { field: '', message: 'Gagal umum' },
      ],
    })
    expect(applyApiErrors(form, err)).toBe(true)
    expect(form.getFieldState('email').error?.message).toBe('Email sudah dipakai')
    expect(toastError).toHaveBeenCalledTimes(1)
    expect(toastError).toHaveBeenCalledWith('Gagal umum')
  })
  it('error non-field (mis. 409) -> toast detail', () => {
    const form = setup()
    applyApiErrors(form, new ApiError({ status: 409, code: 'CONFLICT', detail: 'Data bentrok' }))
    expect(toastError).toHaveBeenCalledWith('Data bentrok')
  })
  it('bukan ApiError -> toast generik, return false', () => {
    const form = setup()
    expect(applyApiErrors(form, new Error('boom'))).toBe(false)
    expect(toastError).toHaveBeenCalledOnce()
  })
})
