import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  useCreateDonationPlan,
  useDeleteDonationPlan,
  useListDonationPlans,
  useUpdateDonationPlan,
} from '@/lib/api-generated/donors/donors'
import type { ListDonationPlansParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Daftar donasi rutin (filter donor_id, q). */
export function useDonationPlansList(params?: ListDonationPlansParams) {
  return useListDonationPlans(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Mutasi donasi rutin: invalidasi daftar rencana. */
export function useDonationPlanMutations() {
  const qc = useQueryClient()
  const done = (msg: string) => () => {
    void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/api/v1/masjid/donation-plans') })
    toast.success(msg)
  }
  return {
    create: useCreateDonationPlan({ mutation: { onSuccess: done('Donasi rutin dibuat'), onError } }),
    update: useUpdateDonationPlan({ mutation: { onSuccess: done('Donasi rutin disimpan'), onError } }),
    remove: useDeleteDonationPlan({ mutation: { onSuccess: done('Donasi rutin dihapus'), onError } }),
  }
}
