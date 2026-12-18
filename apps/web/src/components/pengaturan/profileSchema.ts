import { z } from 'zod'
import type { OrgProfile } from './types'

const optional = (max: number) => z.string().trim().max(max, `Maksimal ${max} karakter`)

export const profileSchema = z.object({
  name: z.string().trim().min(1, 'Nama organisasi wajib diisi').max(200, 'Maksimal 200 karakter'),
  short_name: z.string().trim().min(1, 'Singkatan wajib diisi').max(50, 'Maksimal 50 karakter'),
  address: optional(500),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[0-9+][0-9 -]{5,19}$/.test(v), 'Nomor telepon tidak valid (6-20 digit)'),
  email: optional(254).refine((v) => v === '' || z.string().email().safeParse(v).success, 'Format email tidak valid'),
  website: optional(255).refine((v) => v === '' || /^https?:\/\/\S+$/i.test(v), 'Tulis lengkap dengan http:// atau https://'),
})

export type ProfileValues = z.infer<typeof profileSchema>

export const profileToValues = (o: OrgProfile): ProfileValues => ({
  name: o.name,
  short_name: o.short_name,
  address: o.address ?? '',
  phone: o.phone ?? '',
  email: o.email ?? '',
  website: o.website ?? '',
})

const nul = (v: string) => (v === '' ? null : v)

export const profileToRequest = (v: ProfileValues) => ({
  name: v.name,
  short_name: v.short_name,
  address: nul(v.address),
  phone: nul(v.phone),
  email: nul(v.email),
  website: nul(v.website),
})
