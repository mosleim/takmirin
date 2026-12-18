import { useGetMe } from '@/lib/api-generated/auth/auth'
import { ME_STALE_TIME } from '@/lib/guards'

/** Sumber kebenaran sesi (tanpa context). 401 = belum login. */
export function useMe() {
  return useGetMe({ query: { retry: false, staleTime: ME_STALE_TIME } })
}
