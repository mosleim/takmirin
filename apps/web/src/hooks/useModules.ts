import type { ModuleKey } from '@/lib/api-generated/model/moduleKey'
import { useMe } from '@/hooks/useMe'

export function useModuleEnabled(key: ModuleKey): boolean {
  return useMe().data?.data.enabled_modules.includes(key) ?? false
}
