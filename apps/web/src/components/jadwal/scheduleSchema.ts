import { z } from 'zod'

const time = z.string().regex(/^\d{2}:\d{2}$/, 'Jam wajib diisi')

export const scheduleSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal wajib diisi'),
    prayer: z.enum(['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya', 'jumat', 'tarawih', 'idul_fitri', 'idul_adha', 'lainnya']),
    kind: z.enum(['imam', 'khatib']),
    start_time: time,
    end_time: time,
    topic: z.string().trim().max(300, 'Maksimal 300 karakter'),
    notes: z.string().trim().max(1000, 'Maksimal 1000 karakter'),
    cancelled: z.boolean(),
  })
  .refine((v) => !v.start_time || !v.end_time || v.end_time > v.start_time, {
    path: ['end_time'],
    message: 'Jam selesai harus setelah jam mulai',
  })

export type ScheduleFormValues = z.infer<typeof scheduleSchema>
