import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  useCreateSchedule,
  useDeleteSchedule,
  useGetSchedule,
  useGetScheduleRecap,
  useListSchedules,
  useSwapScheduleAssignee,
  useUpdateSchedule,
} from '@/lib/api-generated/schedule/schedule'
import type { ListSchedulesParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Daftar jadwal imam & khatib. `from` dan `to` (YYYY-MM-DD, maks 62 hari) wajib; tanpa keduanya tidak memanggil API. */
export function useSchedules(params: ListSchedulesParams) {
  return useListSchedules(params, {
    query: { enabled: !!params.from && !!params.to, retry: false, placeholderData: keepPreviousData },
  })
}

/** Detail satu jadwal. */
export function useSchedule(id: string | undefined) {
  return useGetSchedule(id ?? '', { query: { enabled: !!id, retry: false } })
}

/** Rekap jumlah imam/khatib per petugas untuk satu bulan (`YYYY-MM`, zona waktu organisasi). */
export function useScheduleRecap(month: string | undefined) {
  return useGetScheduleRecap({ month: month ?? '' }, { query: { enabled: !!month, retry: false } })
}

/** Invalidasi semua cache jadwal (daftar, detail, rekap) + halaman publik + notifikasi (swap menghasilkan notifikasi). */
function useRefreshSchedules() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({
      predicate: (q) => {
        const k = String(q.queryKey[0])
        return k.startsWith('/api/v1/masjid/schedules') || k.startsWith('/api/v1/public/') || k === '/api/v1/notifications'
      },
    })
  }
}

/** Mutasi jadwal: invalidasi cache + toast sukses/gagal (galat bentrok 409 memakai ApiError.detail). */
export function useScheduleMutations() {
  const refresh = useRefreshSchedules()
  const done = (msg: string) => () => {
    refresh()
    toast.success(msg)
  }
  const create = useCreateSchedule({ mutation: { onSuccess: done('Jadwal dibuat'), onError } })
  const update = useUpdateSchedule({ mutation: { onSuccess: done('Jadwal disimpan'), onError } })
  const remove = useDeleteSchedule({ mutation: { onSuccess: done('Jadwal dihapus'), onError } })
  const swap = useSwapScheduleAssignee({ mutation: { onSuccess: done('Petugas diganti'), onError } })
  return { create, update, remove, swap }
}
