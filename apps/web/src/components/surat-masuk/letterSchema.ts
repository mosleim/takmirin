import { z } from 'zod'
import type { LetterIn } from './types'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal wajib diisi')

export const letterSchema = z
  .object({
    letter_number: z.string().trim().max(100, 'Maksimal 100 karakter'),
    sender: z.string().trim().min(1, 'Pengirim wajib diisi').max(200, 'Maksimal 200 karakter'),
    subject: z.string().trim().min(1, 'Perihal wajib diisi').max(300, 'Maksimal 300 karakter'),
    letter_date: date,
    received_date: date,
    category: z.enum(['undangan', 'permohonan', 'pemberitahuan', 'edaran', 'lainnya']),
    summary: z.string().trim().max(2000, 'Maksimal 2000 karakter'),
  })
  .refine((v) => v.received_date >= v.letter_date, {
    path: ['received_date'],
    message: 'Tanggal diterima tidak boleh sebelum tanggal surat',
  })

export type LetterFormValues = z.infer<typeof letterSchema>

/** Tanggal hari ini (YYYY-MM-DD) di zona waktu organisasi. */
export function todayISO(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' })
}

export const emptyLetterValues = (): LetterFormValues => ({
  letter_number: '',
  sender: '',
  subject: '',
  letter_date: todayISO(),
  received_date: todayISO(),
  category: 'pemberitahuan',
  summary: '',
})

export const letterToValues = (l: LetterIn): LetterFormValues => ({
  letter_number: l.letter_number ?? '',
  sender: l.sender,
  subject: l.subject,
  letter_date: l.letter_date,
  received_date: l.received_date,
  category: l.category,
  summary: l.summary ?? '',
})

/**
 * Kolom opsional kosong: create mengirim `null`; update mengirim string kosong karena `null` pada PATCH
 * berarti "tidak diubah" (kontrak 07-be), sehingga isian lama tetap dapat dikosongkan.
 */
export function valuesToRequest(v: LetterFormValues, update = false) {
  const nul = (s: string) => (s === '' ? (update ? '' : null) : s)
  return {
    letter_number: nul(v.letter_number),
    sender: v.sender,
    subject: v.subject,
    letter_date: v.letter_date,
    received_date: v.received_date,
    category: v.category,
    summary: nul(v.summary),
  }
}

export const MAX_ATTACHMENTS = 10
export const MAX_FILE_SIZE = 10 * 1024 * 1024
