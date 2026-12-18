import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  getListNotificationsQueryKey,
  useListNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
} from '@/lib/api-generated/notifications/notifications'
import type { ListNotificationsParams } from '@/lib/api-generated/model'

/** Polling lonceng TopBar (milidetik). */
export const NOTIFICATIONS_REFETCH_MS = 60_000

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')

/** Notifikasi milik saya (terbaru dulu). Di-poll tiap 60 detik dan saat jendela kembali fokus. */
export function useNotifications(params?: ListNotificationsParams) {
  return useListNotifications(params, {
    query: {
      retry: false,
      refetchInterval: NOTIFICATIONS_REFETCH_MS,
      refetchOnWindowFocus: true,
      placeholderData: keepPreviousData,
    },
  })
}

/** Jumlah notifikasi belum dibaca untuk lencana lonceng (memakai meta.total, hanya 1 baris diminta). */
export function useUnreadNotificationCount() {
  const q = useNotifications({ unread_only: true, limit: 1 })
  return { ...q, count: q.data?.meta.total ?? 0 }
}

/** Tandai dibaca (satu/semua): invalidasi semua daftar notifikasi. */
export function useNotificationActions() {
  const qc = useQueryClient()
  const refresh = () => void qc.invalidateQueries({ queryKey: getListNotificationsQueryKey().slice(0, 1) })
  const onError = (e: unknown) => toast.error(errMsg(e))
  const markRead = useMarkNotificationRead({ mutation: { onSuccess: refresh, onError } })
  const markAllRead = useMarkAllNotificationsRead({ mutation: { onSuccess: refresh, onError } })
  return { markRead, markAllRead }
}
