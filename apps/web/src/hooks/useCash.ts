import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  useCreateCashTransaction,
  useDeleteCashTransaction,
  useGetCashSummary,
  useGetCashTransaction,
  useListCashTransactions,
  useUpdateCashTransaction,
} from '@/lib/api-generated/kas/kas'
import type { ListCashTransactionsParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Daftar transaksi kas; `balance_after` dipakai apa adanya dari server (tidak dihitung ulang di klien). */
export function useCashTransactions(params?: ListCashTransactionsParams) {
  return useListCashTransactions(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Detail satu transaksi kas. */
export function useCashTransaction(id: string | undefined) {
  return useGetCashTransaction(id ?? '', { query: { enabled: !!id, retry: false } })
}

/** Ringkasan kas: saldo, masuk dan keluar bulan berjalan. */
export function useCashSummary() {
  return useGetCashSummary({ query: { retry: false } })
}

/** Mutasi transaksi kas: invalidasi daftar/detail/ringkasan/laporan (+ halaman publik), toast sukses/gagal. */
export function useCashMutations() {
  const qc = useQueryClient()
  const refresh = () => {
    void qc.invalidateQueries({
      predicate: (q) => {
        const k = String(q.queryKey[0])
        return k.startsWith('/api/v1/masjid/cash') || k.startsWith('/api/v1/public/')
      },
    })
  }
  const done = (msg: string) => () => {
    refresh()
    toast.success(msg)
  }
  return {
    create: useCreateCashTransaction({ mutation: { onSuccess: done('Transaksi kas dicatat'), onError } }),
    update: useUpdateCashTransaction({ mutation: { onSuccess: done('Transaksi kas disimpan'), onError } }),
    remove: useDeleteCashTransaction({ mutation: { onSuccess: done('Transaksi kas dihapus'), onError } }),
  }
}
