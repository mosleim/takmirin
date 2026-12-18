import { useGetPublicSite } from '@/lib/api-generated/site/site'

/** Profil, navigasi, modul aktif, dan halaman terbit situs publik. Tanpa sesi (tanpa useMe). */
export function usePublicSite(orgSlug: string | undefined) {
  return useGetPublicSite(orgSlug ?? '', {
    query: { enabled: !!orgSlug, retry: false, staleTime: 60 * 1000 },
  })
}
