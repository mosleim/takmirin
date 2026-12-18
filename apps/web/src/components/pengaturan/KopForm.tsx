import { Plus, Trash2 } from 'lucide-react'
import { Controller, useFieldArray } from 'react-hook-form'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Switch } from '@/components/ui/Switch'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useUpdateOrganizationSettings } from '@/hooks/useOrganizationSettings'
import { KopPreview } from './KopPreview'
import type { OrgSettings } from './types'

export const MAX_KOP_LINES = 5
const FORM_ID = 'kop-form'

const kopSchema = z.object({
  lines: z.array(z.object({ text: z.string().trim().max(200, 'Maksimal 200 karakter') })).max(MAX_KOP_LINES),
  show_logo: z.boolean(),
})
type KopValues = z.infer<typeof kopSchema>

const toValues = (s: OrgSettings): KopValues => ({
  lines: s.kop_lines.map((text) => ({ text })),
  show_logo: s.kop_show_logo,
})

/** Edit baris kop (maks. 5) + tampilkan logo, dengan pratinjau langsung. */
export function KopForm({ settings }: { settings: OrgSettings }) {
  const update = useUpdateOrganizationSettings()
  const form = useZodForm(kopSchema, { defaultValues: toValues(settings) })
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines' })
  const { errors, isDirty } = form.formState
  const values = form.watch()

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const res = await update.mutateAsync({
        data: { kop_lines: v.lines.map((l) => l.text).filter((t) => t !== ''), kop_show_logo: v.show_logo },
      })
      form.reset(toValues(res.data))
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <form id={FORM_ID} onSubmit={onSubmit} noValidate className="max-w-2xl space-y-4">
      <KopPreview lines={values.lines.map((l) => l.text)} showLogo={values.show_logo} logoUrl={settings.logo_url} />

      <Card className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Baris kop</h2>
          <p className="text-sm text-muted">
            Baris pertama tampil tebal (nama organisasi); baris berikutnya untuk alamat, telepon, dan email. Maksimal {MAX_KOP_LINES} baris.
          </p>
        </div>
        {fields.length === 0 && <p className="text-sm text-muted">Belum ada baris.</p>}
        <ul className="space-y-3">
          {fields.map((f, i) => (
            <li key={f.id} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <FormField label={`Baris ${i + 1}`} error={errors.lines?.[i]?.text?.message}>
                  <Input autoComplete="off" {...form.register(`lines.${i}.text`)} />
                </FormField>
              </div>
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label={`Hapus baris ${i + 1}`}
                className="mt-6 grid size-11 shrink-0 place-items-center rounded-md border border-border text-danger-text hover:bg-danger-soft"
              >
                <Trash2 aria-hidden className="size-5" />
              </button>
            </li>
          ))}
        </ul>
        <Button
          variant="secondary"
          block
          disabled={fields.length >= MAX_KOP_LINES}
          onClick={() => append({ text: '' })}
        >
          <Plus aria-hidden className="size-5" />
          Tambah baris
        </Button>
        <Controller
          control={form.control}
          name="show_logo"
          render={({ field }) => (
            <Switch checked={field.value} onChange={field.onChange} label="Tampilkan logo di kop" hint="Logo diatur di Profil Organisasi." />
          )}
        />
      </Card>

      <StickyActionBar>
        <Button type="submit" size="lg" loading={update.isPending} disabled={!isDirty}>
          Simpan kop
        </Button>
      </StickyActionBar>
    </form>
  )
}
