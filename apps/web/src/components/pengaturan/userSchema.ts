import { z } from 'zod'
import { ROLES } from './userLabels'
import type { AdminUser, UserRole } from './types'

const base = {
  full_name: z.string().trim().min(1, 'Nama wajib diisi').max(200, 'Maksimal 200 karakter'),
  role: z.enum(ROLES as [UserRole, ...UserRole[]]),
  is_active: z.boolean(),
}

export const createUserSchema = z.object({
  ...base,
  email: z.string().trim().min(1, 'Email wajib diisi').max(254, 'Maksimal 254 karakter').email('Format email tidak valid'),
  password: z.string().min(8, 'Sandi minimal 8 karakter').max(128, 'Maksimal 128 karakter'),
})

export const editUserSchema = z.object({ ...base, email: z.string(), password: z.string() })

export type UserFormValues = z.infer<typeof createUserSchema>

export const emptyUserValues: UserFormValues = {
  full_name: '',
  email: '',
  role: 'anggota',
  password: '',
  is_active: true,
}

export const userToValues = (u: AdminUser): UserFormValues => ({
  full_name: u.full_name,
  email: u.email,
  role: u.role,
  password: '',
  is_active: u.is_active,
})
