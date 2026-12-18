import { z } from 'zod'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal tidak valid')
const optionalDate = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Tanggal tidak valid')
const amount = z
  .number({ invalid_type_error: 'Jumlah wajib diisi', required_error: 'Jumlah wajib diisi' })
  .int('Jumlah harus bilangan bulat')
  .min(1, 'Jumlah minimal Rp 1')
  .max(1_000_000_000_000, 'Jumlah terlalu besar')

export const donorSchema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi').max(200, 'Maksimal 200 karakter'),
  phone: z.string().trim().max(20, 'Maksimal 20 karakter'),
  email: z.union([z.literal(''), z.string().trim().email('Format email tidak valid').max(254, 'Maksimal 254 karakter')]),
  address: z.string().trim().max(500, 'Maksimal 500 karakter'),
  notes: z.string().trim().max(1000, 'Maksimal 1000 karakter'),
  is_anonymous: z.boolean(),
})
export type DonorFormValues = z.infer<typeof donorSchema>

export const donationSchema = z
  .object({
    donor_id: z.string(),
    donor_name: z.string().trim().max(200, 'Maksimal 200 karakter'),
    amount,
    method: z.enum(['tunai', 'transfer', 'qris']),
    purpose: z.enum(['infaq', 'sedekah', 'zakat', 'wakaf', 'pembangunan', 'lainnya']),
    received: z.boolean(),
    received_on: optionalDate,
    due_on: optionalDate,
    note: z.string().trim().max(1000, 'Maksimal 1000 karakter'),
    is_anonymous: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (!v.donor_id && !v.donor_name) ctx.addIssue({ code: 'custom', path: ['donor_name'], message: 'Pilih donatur atau ketik nama' })
    if (v.received && !v.received_on) ctx.addIssue({ code: 'custom', path: ['received_on'], message: 'Tanggal diterima wajib diisi' })
  })
export type DonationFormValues = z.infer<typeof donationSchema>

export const planSchema = z
  .object({
    donor_id: z.string().min(1, 'Pilih donatur'),
    amount,
    frequency: z.enum(['weekly', 'monthly']),
    day_of_week: z.number().int().min(0).max(6),
    day_of_month: z.number().int().min(1).max(28),
    start_on: date,
    end_on: optionalDate,
    purpose: z.enum(['infaq', 'sedekah', 'zakat', 'wakaf', 'pembangunan', 'lainnya']),
    is_active: z.boolean(),
  })
  .refine((v) => !v.end_on || v.end_on >= v.start_on, { path: ['end_on'], message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' })
export type PlanFormValues = z.infer<typeof planSchema>
