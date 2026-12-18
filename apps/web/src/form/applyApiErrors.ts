import type { FieldPath, FieldValues, UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'

/**
 * Memetakan `ApiError.errors[]` ke error field RHF. Error tanpa field dan error tanpa daftar field
 * (mis. 401/403/409) ditampilkan sebagai toast. Mengembalikan true bila `err` adalah ApiError.
 */
export function applyApiErrors<T extends FieldValues>(
  form: UseFormReturn<T>,
  err: unknown,
): boolean {
  if (!(err instanceof ApiError)) {
    toast.error('Terjadi kesalahan. Coba lagi.')
    return false
  }
  for (const fe of err.errors) {
    if (fe.field) form.setError(fe.field as FieldPath<T>, { type: 'server', message: fe.message })
    else toast.error(fe.message)
  }
  if (err.errors.length === 0) toast.error(err.detail || err.message)
  return true
}
