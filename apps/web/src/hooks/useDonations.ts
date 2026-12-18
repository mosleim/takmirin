import { keepPreviousData, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import { downloadBlob, shareFileOrDownload } from '@/lib/download'
import {
  downloadDonationReceipt,
  useCancelDonation,
  useConfirmDonation,
  useCreateDonation,
  useDeleteDonation,
  useGetDonation,
  useListDonations,
  useUpdateDonation,
} from '@/lib/api-generated/donors/donors'
import type { ListDonationsParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Daftar donasi (status, donor_id, from, to, q, purpose). Nama donatur anonim disamarkan oleh server. */
export function useDonationsList(params?: ListDonationsParams) {
  return useListDonations(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Detail donasi. */
export function useDonation(id: string | undefined) {
  return useGetDonation(id ?? '', { query: { enabled: !!id, retry: false } })
}

/**
 * Mutasi donasi. Donasi diterima/diubah/dihapus memengaruhi kas, jadi kunci kas (daftar, ringkasan,
 * laporan) dan halaman publik ikut diinvalidasi bersama daftar/detail donasi.
 */
export function useDonationMutations() {
  const qc = useQueryClient()
  const refresh = () => {
    void qc.invalidateQueries({
      predicate: (q) => {
        const k = String(q.queryKey[0])
        return k.startsWith('/api/v1/masjid/donations') || k.startsWith('/api/v1/masjid/cash') || k.startsWith('/api/v1/public/')
      },
    })
  }
  const done = (msg: string) => () => {
    refresh()
    toast.success(msg)
  }
  return {
    create: useCreateDonation({ mutation: { onSuccess: done('Donasi dicatat'), onError } }),
    update: useUpdateDonation({ mutation: { onSuccess: done('Donasi disimpan'), onError } }),
    remove: useDeleteDonation({ mutation: { onSuccess: done('Donasi dihapus'), onError } }),
    confirm: useConfirmDonation({ mutation: { onSuccess: done('Donasi dikonfirmasi'), onError } }),
    cancel: useCancelDonation({ mutation: { onSuccess: done('Donasi dibatalkan'), onError } }),
  }
}

/**
 * Ambil kwitansi PDF sebagai Blob lalu bagikan (Web Share) atau unduh. `receiptNo` hanya untuk nama berkas.
 * `mode: 'download'` memaksa unduh langsung (tanpa lembar bagikan); bawaan 'share' = bagikan bila didukung, jika tidak unduh.
 */
export function useDownloadDonationReceipt() {
  return useMutation({
    mutationFn: async (v: { id: string; receiptNo?: string | null; mode?: 'share' | 'download' }) => {
      const blob = await downloadDonationReceipt(v.id)
      const name = `kwitansi-${(v.receiptNo ?? v.id).replace(/[\s/]+/g, '-')}.pdf`
      if (v.mode === 'download') {
        downloadBlob(blob, name)
        return 'downloaded' as const
      }
      return shareFileOrDownload(blob, name, 'application/pdf')
    },
    onError: (e) => toast.error(errMsg(e)),
  })
}
