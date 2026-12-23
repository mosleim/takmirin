import { z } from 'zod'
import { htmlToText, MAX_FIELDS, referencedFieldKeys, unknownPlaceholders } from './labels'
import type { LetterField, LetterOut, LetterTemplate } from './types'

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
  field_values: z.record(z.string().max(2000, 'Maksimal 2000 karakter')),
})
export type LetterOutFormValues = z.infer<typeof letterOutSchema>

export const templateSchema = z.object({
  name: z.string().trim().min(1, 'Nama templat wajib diisi').max(200, 'Maksimal 200 karakter'),
  code,
  subject_default: z.string().trim().max(300, 'Maksimal 300 karakter'),
  body_html: body,
  is_active: z.boolean(),
  fields: z
    .array(
      z.object({
        key: z.string(),
        label: z
          .string()
          .trim()
          .min(1, 'Label wajib diisi')
          .max(80, 'Maksimal 80 karakter'),
        type: z.enum(['text', 'long_text', 'date', 'time']),
        required: z.boolean(),
      }),
    )
    .max(MAX_FIELDS, `Maksimal ${MAX_FIELDS} isian`),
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
  field_values: {},
})

export const letterToValues = (l: LetterOut): LetterOutFormValues => ({
  recipient: l.recipient,
  subject: l.subject,
  letter_date: l.letter_date,
  code: l.code,
  body_html: l.body_html,
  signer_ids: l.signer_ids,
  field_values: {
    ...Object.fromEntries(l.fields.map((f) => [f.key, ''])),
    ...l.field_values,
  },
})

export const emptyTemplateValues = (): TemplateFormValues => ({
  name: '',
  code: '',
  subject_default: '',
  body_html: '',
  is_active: true,
  fields: [],
})

export const templateToValues = (t: LetterTemplate): TemplateFormValues => ({
  name: t.name,
  code: t.code,
  subject_default: t.subject_default ?? '',
  body_html: t.body_html,
  is_active: t.is_active,
  fields: t.fields,
})

/**
 * Definisi isian yang berlaku untuk draf, meniru server: templat yang sama dengan yang tersimpan
 * mempertahankan definisi surat (ditambah isian templat yang dirujuk isi), templat lain menggantinya.
 */
export function letterFields(
  letter: LetterOut | undefined,
  templateId: string | null,
  template: LetterTemplate | undefined,
  body: string,
): LetterField[] {
  const fromTemplate = template && template.id === templateId ? template.fields : []
  if (!letter || templateId !== (letter.template_id ?? null)) return fromTemplate
  const referenced = referencedFieldKeys(body)
  const have = new Set(letter.fields.map((f) => f.key))
  return [
    ...letter.fields,
    ...fromTemplate.filter((f) => referenced.has(f.key) && !have.has(f.key)),
  ]
}

const VALUE_SHAPE: Partial<Record<LetterField['type'], RegExp>> = {
  date: /^\d{4}-\d{2}-\d{2}$/,
  time: /^([01]\d|2[0-3]):[0-5]\d$/,
}

/**
 * Peta `field_values` lengkap untuk dikirim (PATCH mengganti seluruh peta). Nilai lama yang tidak cocok
 * dengan jenis isian (setelah ganti templat) dikosongkan agar server tidak menolak.
 */
export function sendableValues(
  fields: LetterField[],
  values: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    fields.map((f) => {
      const v = values[f.key] ?? ''
      return [f.key, VALUE_SHAPE[f.type]?.test(v) === false ? '' : v]
    }),
  )
}

/** Kelengkapan sebelum "Ajukan review" (mirip validasi Submit di backend). */
export function submitProblems(v: LetterOutFormValues, fields: LetterField[]) {
  const out: {
    field: 'body_html' | 'signer_ids' | `field_values.${string}`
    message: string
  }[] = []
  const values = sendableValues(fields, v.field_values)
  for (const f of fields) {
    if (f.required && !values[f.key].trim())
      out.push({ field: `field_values.${f.key}`, message: `${f.label} wajib diisi` })
  }
  if (htmlToText(v.body_html) === '')
    out.push({ field: 'body_html', message: 'Isi surat wajib diisi' })
  if (v.signer_ids.length < 1)
    out.push({ field: 'signer_ids', message: 'Pilih minimal satu penandatangan' })
  return out
}
