import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  useActivatePeriod as useActivatePeriodMutation,
  useCreatePeriod as useCreatePeriodMutation,
  useDeletePeriod as useDeletePeriodMutation,
  useGetPeriod,
  useListPeriods,
  useUpdatePeriod as useUpdatePeriodMutation,
} from '@/lib/api-generated/structure/structure'
import type { ListPeriodsParams } from '@/lib/api-generated/model'
import type { ApiError } from '@/lib/api-mutator'

const errorMessage = (e: unknown) => (e as ApiError).detail || 'Terjadi kesalahan'

/** Kunci query yang basi setelah periode berubah (periode, jabatan, bagan). */
function useInvalidatePeriods() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ['/api/v1/periods', '/api/v1/positions', '/api/v1/org-chart'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
}

/** Daftar periode kepengurusan (`q`, `sort`, `page`, `limit`). */
export function usePeriods(params?: ListPeriodsParams) {
  return useListPeriods(params)
}

export function usePeriod(id: string | undefined) {
  return useGetPeriod(id ?? '', { query: { enabled: !!id } })
}

export function useCreatePeriod() {
  const invalidate = useInvalidatePeriods()
  return useCreatePeriodMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Periode dibuat')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

export function useUpdatePeriod() {
  const invalidate = useInvalidatePeriods()
  return useUpdatePeriodMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Periode disimpan')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

export function useDeletePeriod() {
  const invalidate = useInvalidatePeriods()
  return useDeletePeriodMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Periode dihapus')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

/** Mengaktifkan periode (yang lain otomatis nonaktif). */
export function useActivatePeriod() {
  const invalidate = useInvalidatePeriods()
  return useActivatePeriodMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Periode diaktifkan')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}
