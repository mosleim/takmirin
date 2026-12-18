import { useGetPublicOrgChart } from '@/lib/api-generated/site/site'

/** Bagan organisasi publik periode aktif (tanpa kontak pribadi). Tanpa sesi. */
export function usePublicOrgChart(orgSlug: string | undefined) {
  return useGetPublicOrgChart(orgSlug ?? '', {
    query: { enabled: !!orgSlug, retry: false, staleTime: 60 * 1000 },
  })
}
