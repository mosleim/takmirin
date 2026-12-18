import { useGetHealth } from '@/lib/api-generated/health/health'

/** Status layanan API (bukti pipeline generate -> hook -> halaman hidup). */
export function useHealth() {
  const query = useGetHealth()
  return {
    status: query.data?.data.status,
    db: query.data?.data.db,
    version: query.data?.data.version,
    isLoading: query.isLoading,
    isError: query.isError,
  }
}
