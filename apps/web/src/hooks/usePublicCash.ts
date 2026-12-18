import { useGetPublicCashReport } from '@/lib/api-generated/kas/kas'
import type { GetPublicCashReportParams } from '@/lib/api-generated/model'

/**
 * Laporan kas publik (tanpa sesi; tanpa lampiran dan nama donatur). 404 bila organisasi tidak
 * mempublikasikannya atau modul masjid mati; tanpa slug tidak memanggil API.
 */
export function usePublicCash(orgSlug: string | undefined, params?: GetPublicCashReportParams) {
  return useGetPublicCashReport(orgSlug ?? '', params, { query: { enabled: !!orgSlug, retry: false, staleTime: 60 * 1000 } })
}
