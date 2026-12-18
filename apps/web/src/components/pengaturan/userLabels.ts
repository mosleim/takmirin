import type { UserRole } from './types'

export const ROLE_LABEL: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  ketua: 'Ketua',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  anggota: 'Anggota',
}

export const ROLES = Object.keys(ROLE_LABEL) as UserRole[]
