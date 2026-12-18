import { z } from 'zod'

const optionalTime = z.string().regex(/^(\d{2}:\d{2})?$/, 'Jam tidak valid')

export const kajianSchema = z
  .object({
    title: z.string().trim().min(1, 'Judul kajian wajib diisi').max(300, 'Maksimal 300 karakter'),
    speaker_name: z.string().trim().min(1, 'Nama pemateri wajib diisi').max(200, 'Maksimal 200 karakter'),
    category: z.string().trim().max(100, 'Maksimal 100 karakter'),
    location: z.string().trim().max(300, 'Maksimal 300 karakter'),
    description: z.string().trim().max(5000, 'Maksimal 5000 karakter'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal wajib diisi'),
    start_time: z.string().regex(/^\d{2}:\d{2}$/, 'Jam mulai wajib diisi'),
    end_time: optionalTime,
    status: z.enum(['scheduled', 'done', 'cancelled']),
  })
  .refine((v) => !v.end_time || !v.start_time || v.end_time > v.start_time, {
    path: ['end_time'],
    message: 'Jam selesai harus setelah jam mulai',
  })

export type KajianFormValues = z.infer<typeof kajianSchema>
