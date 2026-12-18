import { useGetPublicKajian } from '@/lib/api-generated/kajian/kajian'
import { useGetPublicSchedules } from '@/lib/api-generated/schedule/schedule'
import type { GetPublicKajianParams } from '@/lib/api-generated/model'

/**
 * Jadwal imam/khatib (bulan `YYYY-MM`, default bulan berjalan di server) dan kajian publik
 * (mendatang + 20 terakhir selesai). Tanpa sesi; tanpa slug tidak memanggil API.
 * 404 MODULE_DISABLED bila modul masjid mati (UI menyembunyikan bagian ini).
 */
export function usePublicMasjid(
  orgSlug: string | undefined,
  opts: { month?: string; kajian?: GetPublicKajianParams } = {},
) {
  const query = { enabled: !!orgSlug, retry: false, staleTime: 60 * 1000 }
  const schedules = useGetPublicSchedules(orgSlug ?? '', opts.month ? { month: opts.month } : undefined, { query })
  const kajian = useGetPublicKajian(orgSlug ?? '', opts.kajian, { query })
  return { schedules, kajian }
}
