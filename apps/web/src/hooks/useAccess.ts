import { useMe } from '@/hooks/useMe'

/** Status akses organisasi (diatur pengelola layanan). `readonly` = perubahan data akan ditolak server. */
export function useAccess() {
  const access = useMe().data?.data.access
  return { access, readonly: access?.level === 'readonly' }
}
