import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  useCreateDonor,
  useDeleteDonor,
  useGetDonor,
  useListDonors,
  useUpdateDonor,
} from '@/lib/api-generated/donors/donors'
import type { ListDonorsParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Daftar donatur (q = nama/telepon). */
export function useDonorsList(params?: ListDonorsParams) {
  return useListDonors(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Detail donatur. */
export function useDonor(id: string | undefined) {
  return useGetDonor(id ?? '', { query: { enabled: !!id, retry: false } })
}

/** Mutasi donatur: invalidasi daftar/detail dan rencana donasi (nama donatur ikut tampil di sana). */
export function useDonorMutations() {
  const qc = useQueryClient()
  const refresh = () => {
    void qc.invalidateQueries({
      predicate: (q) => {
        const k = String(q.queryKey[0])
        return k.startsWith('/api/v1/masjid/donors') || k.startsWith('/api/v1/masjid/donation-plans')
      },
    })
  }
  const done = (msg: string) => () => {
    refresh()
    toast.success(msg)
  }
  return {
    create: useCreateDonor({ mutation: { onSuccess: done('Donatur ditambahkan'), onError } }),
    update: useUpdateDonor({ mutation: { onSuccess: done('Donatur disimpan'), onError } }),
    remove: useDeleteDonor({ mutation: { onSuccess: done('Donatur dihapus'), onError } }),
  }
}
