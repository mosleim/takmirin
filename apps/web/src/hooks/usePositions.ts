import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  useCreateAssignment as useCreateAssignmentMutation,
  useCreatePosition as useCreatePositionMutation,
  useDeleteAssignment as useDeleteAssignmentMutation,
  useDeletePosition as useDeletePositionMutation,
  useGetPosition,
  useListPositions,
  useUpdateAssignment as useUpdateAssignmentMutation,
  useUpdatePosition as useUpdatePositionMutation,
} from '@/lib/api-generated/structure/structure'
import type { ListPositionsParams } from '@/lib/api-generated/model'
import type { ApiError } from '@/lib/api-mutator'

const errorMessage = (e: unknown) => (e as ApiError).detail || 'Terjadi kesalahan'

/** Jabatan, bagan, dan jabatan pada anggota ikut basi saat jabatan/penugasan berubah. */
function useInvalidatePositions() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ['/api/v1/positions', '/api/v1/org-chart', '/api/v1/members'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
}

/** Pohon jabatan bersarang satu periode (tanpa periodId = periode aktif). */
export function usePositionsTree(periodId?: string) {
  return useListPositions({ tree: true, ...(periodId ? { period_id: periodId } : {}) })
}

/** Daftar datar jabatan (urut `sort_order`). */
export function usePositionsList(params?: ListPositionsParams) {
  return useListPositions({ ...params, tree: false })
}

export function usePosition(id: string | undefined) {
  return useGetPosition(id ?? '', { query: { enabled: !!id } })
}

export function useCreatePosition() {
  const invalidate = useInvalidatePositions()
  return useCreatePositionMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Jabatan dibuat')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

export function useUpdatePosition() {
  const invalidate = useInvalidatePositions()
  return useUpdatePositionMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Jabatan disimpan')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

export function useDeletePosition() {
  const invalidate = useInvalidatePositions()
  return useDeletePositionMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Jabatan dihapus')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

/** Menetapkan pemegang jabatan. */
export function useCreateAssignment() {
  const invalidate = useInvalidatePositions()
  return useCreateAssignmentMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Pemegang jabatan ditetapkan')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

/** Mengubah/mengakhiri penetapan (`end_date`). */
export function useUpdateAssignment() {
  const invalidate = useInvalidatePositions()
  return useUpdateAssignmentMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Penetapan disimpan')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

export function useDeleteAssignment() {
  const invalidate = useInvalidatePositions()
  return useDeleteAssignmentMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Penetapan dihapus')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}
