import { useGetOrgChart } from '@/lib/api-generated/structure/structure'

/** Bagan organisasi satu periode; tanpa `periodId` dipakai periode aktif. */
export function useOrgChart(periodId?: string) {
  return useGetOrgChart(periodId ? { period_id: periodId } : undefined)
}
