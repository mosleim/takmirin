import { z } from 'zod'
import type { Member } from './types'

const optionalDate = z.string().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Tanggal tidak valid')

export const memberSchema = z.object({
  full_name: z.string().trim().min(1, 'Nama wajib diisi').max(200, 'Nama terlalu panjang (maks. 200 karakter)'),
  member_no: z.string().trim().max(50, 'Maksimal 50 karakter'),
  gender: z.enum(['', 'L', 'P']),
  birth_date: optionalDate,
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[0-9+][0-9 -]{5,19}$/.test(v), 'Nomor telepon tidak valid (6-20 digit)'),
  email: z
    .string()
    .trim()
    .max(254, 'Maksimal 254 karakter')
    .refine((v) => v === '' || z.string().email().safeParse(v).success, 'Format email tidak valid'),
  address: z.string().trim().max(500, 'Maksimal 500 karakter'),
  join_date: optionalDate,
  status: z.enum(['active', 'inactive']),
})

export type MemberFormValues = z.infer<typeof memberSchema>

export const emptyMemberValues: MemberFormValues = {
  full_name: '',
  member_no: '',
  gender: '',
  birth_date: '',
  phone: '',
  email: '',
  address: '',
  join_date: '',
  status: 'active',
}

export function memberToValues(m: Member): MemberFormValues {
  return {
    full_name: m.full_name,
    member_no: m.member_no ?? '',
    gender: m.gender === 'L' || m.gender === 'P' ? m.gender : '',
    birth_date: m.birth_date ?? '',
    phone: m.phone ?? '',
    email: m.email ?? '',
    address: m.address ?? '',
    join_date: m.join_date ?? '',
    status: m.status ?? 'active',
  }
}

/** Kolom kosong dikirim `null` agar nilai lama terhapus saat ubah. */
export function valuesToRequest(v: MemberFormValues) {
  const nul = (s: string) => (s === '' ? null : s)
  return {
    full_name: v.full_name,
    member_no: nul(v.member_no),
    gender: nul(v.gender),
    birth_date: nul(v.birth_date),
    phone: nul(v.phone),
    email: nul(v.email),
    address: nul(v.address),
    join_date: nul(v.join_date),
    status: v.status,
  }
}

export const STATUS_LABEL = { active: 'Aktif', inactive: 'Nonaktif' } as const
export const GENDER_LABEL = { L: 'Laki-laki', P: 'Perempuan' } as const

/** Tanggal hari ini (YYYY-MM-DD) di zona waktu organisasi. */
export function todayISO(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' })
}
