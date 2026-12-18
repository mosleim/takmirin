import { useGetOrganizationSettings } from '@/lib/api-generated/organization/organization'
import { useCan } from '@/hooks/useCan'
import { useMe } from '@/hooks/useMe'
import { DEFAULT_TIMEZONE } from '@/lib/format'

/** Org milik sesi + zona waktunya (dari pengaturan org; fallback Asia/Jakarta). */
export function useOrganization() {
  const org = useMe().data?.data.org
  const canRead = useCan('org:read')
  const settings = useGetOrganizationSettings({
    query: { enabled: canRead, staleTime: 5 * 60 * 1000, retry: false },
  })
  return { org, timezone: settings.data?.data.timezone ?? DEFAULT_TIMEZONE }
}
