import { useGetDashboard } from '@/lib/api-generated/dashboard/dashboard'

/**
 * Data beranda. Blok yang tidak berhak (permission/modul) tidak ada di respons;
 * pemanggil memeriksa keberadaan field (`!== undefined`), bukan menganggapnya 0.
 */
export function useDashboard() {
  return useGetDashboard({ query: { retry: false, refetchOnWindowFocus: true } })
}
