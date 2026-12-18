import type { Permission } from '@/lib/api-generated/model/permission'
import { useMe } from '@/hooks/useMe'

/** Satu permission, atau larik = salah satu cukup (any-of). False selama sesi belum termuat. */
export function useCan(permission: Permission | Permission[]): boolean {
  const granted = useMe().data?.data.permissions
  if (!granted) return false
  return (Array.isArray(permission) ? permission : [permission]).some((p) => granted.includes(p))
}
