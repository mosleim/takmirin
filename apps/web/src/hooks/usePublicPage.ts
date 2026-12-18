import { useGetPublicPage } from '@/lib/api-generated/site/site'

/** Satu halaman terbit situs publik (draf/tak ada = 404). Tanpa sesi. */
export function usePublicPage(orgSlug: string | undefined, slug: string | undefined) {
  return useGetPublicPage(orgSlug ?? '', slug ?? '', {
    query: { enabled: !!orgSlug && !!slug, retry: false, staleTime: 60 * 1000 },
  })
}
