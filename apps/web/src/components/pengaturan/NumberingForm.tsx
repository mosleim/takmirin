import { TriangleAlert, Plus, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { useFieldArray } from 'react-hook-form'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { DateInput } from '@/components/ui/DateInput'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useNumberingPreview } from '@/hooks/useNumberingPreview'
import { useUpdateOrganizationSettings } from '@/hooks/useOrganizationSettings'
import { errorMessage } from '@/components/ui/ErrorState'
import type { OrgSettings } from './types'

const FORM_ID = 'numbering-form'

export const NUMBERING_TOKENS: { token: string; label: string }[] = [
  { token: '{NOMOR:3}', label: 'Nomor urut' },
  { token: '{KODE}', label: 'Kode surat' },
  { token: '{ORG}', label: 'Singkatan' },
  { token: '{BULAN_ROMAWI}', label: 'Bulan romawi' },
  { token: '{BULAN}', label: 'Bulan' },
  { token: '{TAHUN}', label: 'Tahun' },
]

const TIMEZONES = [
  { value: 'Asia/Jakarta', label: 'WIB (Asia/Jakarta)' },
  { value: 'Asia/Makassar', label: 'WITA (Asia/Makassar)' },
  { value: 'Asia/Jayapura', label: 'WIT (Asia/Jayapura)' },
]

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pilih tanggal')
const schema = z.object({
  format: z.string().trim().min(1, 'Format wajib diisi').max(200, 'Maksimal 200 karakter'),
  scope: z.enum(['global', 'per_code']),
  reset: z.enum(['yearly', 'monthly', 'never']),
  timezone: z.string().min(1),
  ramadan: z.array(
    z
      .object({
        year: z.string().regex(/^\d{4}$/, 'Tahun 4 digit'),
        start: date,
        end: date,
      })
      .refine((r) => r.start <= r.end, { path: ['end'], message: 'Tanggal akhir harus setelah awal' }),
  ),
})
type Values = z.infer<typeof schema>

const toValues = (s: OrgSettings): Values => ({
  format: s.letter_number_format,
  scope: s.letter_number_scope,
  reset: s.letter_number_reset,
  timezone: s.timezone,
  ramadan: s.ramadan_ranges.map((r) => ({ year: String(r.year), start: r.start, end: r.end })),
})

const todayIn = (tz: string) => {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

/** Penomoran surat: format + token cepat, contoh nomor langsung (debounce 400 ms), Ramadan, zona waktu. */
export function NumberingForm({ settings }: { settings: OrgSettings }) {
  const update = useUpdateOrganizationSettings()
  const form = useZodForm(schema, { defaultValues: toValues(settings) })
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'ramadan' })
  const { errors, isDirty } = form.formState
  const format = form.watch('format')
  const timezone = form.watch('timezone')
  const formatReg = form.register('format')
  const formatRef = useRef<HTMLInputElement | null>(null)

  const preview = useNumberingPreview({
    letter_number_format: format.trim(),
    code: 'UM',
    date: todayIn(timezone),
    sequence: 1,
  })

  const insert = (token: string) => {
    const el = formatRef.current
    const cur = form.getValues('format')
    const start = el?.selectionStart ?? cur.length
    const end = el?.selectionEnd ?? cur.length
    form.setValue('format', cur.slice(0, start) + token + cur.slice(end), { shouldDirty: true, shouldValidate: true })
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const res = await update.mutateAsync({
        data: {
          letter_number_format: v.format,
          letter_number_scope: v.scope,
          letter_number_reset: v.reset,
          timezone: v.timezone,
          ramadan_ranges: v.ramadan.map((r) => ({ year: Number(r.year), start: r.start, end: r.end })),
        },
      })
      form.reset(toValues(res.data))
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  const tzOptions = TIMEZONES.some((t) => t.value === settings.timezone)
    ? TIMEZONES
    : [...TIMEZONES, { value: settings.timezone, label: settings.timezone }]

  return (
    <form id={FORM_ID} onSubmit={onSubmit} noValidate className="max-w-2xl space-y-4">
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Format nomor</h2>
        <FormField label="Format" required hint={
            <>
              Harus memuat {'{NOMOR}'}. Contoh:{' '}
              <span className="font-mono break-all">{'{NOMOR:3}/{KODE}/{ORG}/{BULAN_ROMAWI}/{TAHUN}'}</span>
            </>
          } error={errors.format?.message}>
          <Input
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            {...formatReg}
            ref={(el) => {
              formatReg.ref(el)
              formatRef.current = el
            }}
          />
        </FormField>
        <div>
          <p className="mb-1.5 text-sm font-semibold">Sisipkan token</p>
          <ul className="flex flex-wrap gap-2">
            {NUMBERING_TOKENS.map((t) => (
              <li key={t.token}>
                <button
                  type="button"
                  onClick={() => insert(t.token)}
                  aria-label={`Sisipkan ${t.label} ${t.token}`}
                  className="inline-flex min-h-(--size-btn) items-center rounded-full border border-border bg-surface px-3 font-mono text-sm font-semibold hover:bg-primary-soft active:scale-[0.98]"
                >
                  {t.token}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div aria-live="polite" className="rounded-md border border-primary/30 bg-primary-soft p-3">
          <p className="text-xs font-bold tracking-wider text-subtle uppercase">Contoh nomor (surat kode UM, urutan ke-1)</p>
          {preview.error ? (
            <p role="alert" className="mt-1 text-base font-semibold text-danger-text">
              {errorMessage(preview.error)}
            </p>
          ) : preview.data ? (
            <p data-testid="numbering-preview" className="mt-1 text-xl font-bold break-all tabular">
              {preview.data.data.number}
            </p>
          ) : (
            <Skeleton className="mt-2 h-7 w-2/3" />
          )}
        </div>
        <p className="flex items-start gap-2 text-sm text-warning-text">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          Perubahan tidak mengubah nomor yang sudah terbit.
        </p>

        <FormField label="Cakupan urutan" hint="Satu urutan untuk semua surat, atau terpisah per kode surat.">
          <Select {...form.register('scope')}>
            <option value="global">Satu urutan untuk semua surat</option>
            <option value="per_code">Terpisah per kode surat</option>
          </Select>
        </FormField>
        <FormField label="Atur ulang urutan">
          <Select {...form.register('reset')}>
            <option value="yearly">Setiap tahun</option>
            <option value="monthly">Setiap bulan</option>
            <option value="never">Tidak pernah</option>
          </Select>
        </FormField>
      </Card>

      <Card className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Rentang Ramadan</h2>
          <p className="text-sm text-muted">Diisi manual per tahun; dipakai jadwal masjid. Tidak dihitung otomatis dari kalender Hijriah.</p>
        </div>
        {fields.length === 0 && <p className="text-sm text-muted">Belum ada rentang Ramadan.</p>}
        <ul className="space-y-3">
          {fields.map((f, i) => (
            <li key={f.id} className="rounded-md border border-border p-3">
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Tahun" error={errors.ramadan?.[i]?.year?.message} className="col-span-2 sm:col-span-1">
                  <Input inputMode="numeric" maxLength={4} autoComplete="off" {...form.register(`ramadan.${i}.year`)} />
                </FormField>
                <span className="hidden sm:block" />
                <FormField label="Mulai" error={errors.ramadan?.[i]?.start?.message}>
                  <DateInput {...form.register(`ramadan.${i}.start`)} />
                </FormField>
                <FormField label="Selesai" error={errors.ramadan?.[i]?.end?.message}>
                  <DateInput {...form.register(`ramadan.${i}.end`)} />
                </FormField>
              </div>
              <Button variant="ghost" className="mt-2 text-danger-text" onClick={() => remove(i)} aria-label={`Hapus rentang Ramadan ${i + 1}`}>
                <Trash2 aria-hidden className="size-5" />
                Hapus rentang
              </Button>
            </li>
          ))}
        </ul>
        <Button variant="secondary" block onClick={() => append({ year: String(new Date().getFullYear()), start: '', end: '' })}>
          <Plus aria-hidden className="size-5" />
          Tambah rentang
        </Button>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Zona waktu</h2>
        <FormField label="Zona waktu organisasi" hint="Dipakai untuk tanggal pada nomor dan jadwal.">
          <Select {...form.register('timezone')}>
            {tzOptions.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </FormField>
      </Card>

      <StickyActionBar>
        <Button type="submit" size="lg" loading={update.isPending} disabled={!isDirty}>
          Simpan penomoran
        </Button>
      </StickyActionBar>
    </form>
  )
}
