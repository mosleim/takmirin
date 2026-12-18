import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import {
  getGetMeQueryKey,
  useLogin as useLoginMutation,
  useLogout as useLogoutMutation,
} from '@/lib/api-generated/auth/auth'

/** Login: respons berisi `me`, langsung dipasang ke cache sesi. */
export function useLogin() {
  const qc = useQueryClient()
  return useLoginMutation({
    mutation: {
      onSuccess: (res) => qc.setQueryData(getGetMeQueryKey(), res),
    },
  })
}

// Semua cache runtime dihapus; cache precache Workbox (aset build + offline.html, tanpa data user) dipertahankan
// agar halaman offline tetap tersedia bagi sesi berikutnya.
async function clearCacheStorage() {
  if (typeof caches === 'undefined') return
  const names = (await caches.keys()).filter((k) => !k.startsWith('workbox-precache'))
  await Promise.all(names.map((k) => caches.delete(k)))
}

/** Logout: apa pun hasilnya sisi klien dibersihkan (query cache + Cache Storage SW) lalu ke /login. */
export function useLogout() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  return useLogoutMutation({
    mutation: {
      onSettled: async () => {
        qc.clear()
        await clearCacheStorage().catch(() => undefined)
        await navigate('/login', { replace: true })
      },
    },
  })
}
