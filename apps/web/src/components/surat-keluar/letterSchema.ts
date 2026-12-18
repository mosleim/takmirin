import { z } from 'zod'
import { htmlToText, unknownPlaceholders } from './labels'
import type { LetterOut, LetterTemplate } from './types'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal wajib diisi')

/** Kode klasifikasi: 1-6 huruf besar A-Z (aturan backend); huruf kecil diubah otomatis. */
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{1,6}$/, 'Kode harus 1-6 huruf (A-Z), mis. UM')

const body = z
  .string()
  .max(100000, 'Isi surat terlalu panjang')
  .superRefine((v, ctx) => {
    const bad = unknownPlaceholders(v)
    if (bad.length > 0)
      ctx.addIssue({ code: 'custom', message: `Placeholder tidak dikenal: {{${bad[0]}}}` })
  })

export const letterOutSchema = z.object({
  recipient: z.string().trim().min(1, 'Penerima wajib diisi').max(300, 'Maksimal 300 karakter'),
  subject: z.string().trim().min(1, 'Perihal wajib diisi').max(300, 'Maksimal 300 karakter'),
  letter_date: date,
  code,
  body_html: body,
  signer_ids: z.array(z.string()).max(20, 'Maksimal 20 penandatangan'),
})
export type LetterOutFormValues = z.infer<typeof letterOutSchema>

export const templateSchema = z.object({
  name: z.string().trim().min(1, 'Nama templat wajib diisi').max(200, 'Maksimal 200 karakter'),
  code,
  subject_default: z.string().trim().max(300, 'Maksimal 300 karakter'),
  body_html: body,
  is_active: z.boolean(),
})
export type TemplateFormValues = z.infer<typeof templateSchema>

/** Tanggal hari ini (YYYY-MM-DD) di zona waktu organisasi. */
export function todayISO(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' })
}

export const emptyLetterValues = (): LetterOutFormValues => ({
  recipient: '',
  subject: '',
  letter_date: todayISO(),
  code: '',
  body_html: '',
  signer_ids: [],
})

export const letterToValues = (l: LetterOut): LetterOutFormValues => ({
  recipient: l.recipient,
  subject: l.subject,
  letter_date: l.letter_date,
  code: l.code,
  body_html: l.body_html,
  signer_ids: l.signer_ids,
})

export const emptyTemplateValues = (): TemplateFormValues => ({
  name: '',
  code: '',
  subject_default: '',
  body_html: '',
  is_active: true,
})

export const templateToValues = (t: LetterTemplate): TemplateFormValues => ({
  name: t.name,
  code: t.code,
  subject_default: t.subject_default ?? '',
  body_html: t.body_html,
  is_active: t.is_active,
})

/** Kelengkapan sebelum "Ajukan review" (mirip validasi Submit di backend). */
export function submitProblems(v: LetterOutFormValues) {
  const out: { field: 'body_html' | 'signer_ids'; message: string }[] = []
  if (htmlToText(v.body_html) === '')
    out.push({ field: 'body_html', message: 'Isi surat wajib diisi' })
  if (v.signer_ids.length < 1)
    out.push({ field: 'signer_ids', message: 'Pilih minimal satu penandatangan' })
  return out
}
