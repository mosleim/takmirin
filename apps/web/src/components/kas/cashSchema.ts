import { z } from 'zod'

export const cashSchema = z.object({
  amount: z
    .number({ invalid_type_error: 'Jumlah wajib diisi', required_error: 'Jumlah wajib diisi' })
    .int('Jumlah harus bilangan bulat')
    .min(1, 'Jumlah minimal Rp 1')
    .max(1_000_000_000_000, 'Jumlah terlalu besar'),
  category: z.string().min(1, 'Pilih kategori'),
  occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal wajib diisi'),
  description: z.string().trim().max(500, 'Maksimal 500 karakter'),
})

export type CashFormValues = z.infer<typeof cashSchema>
