import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Controller, useFieldArray } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'
import { FormField } from '@/components/form'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Switch } from '@/components/ui/Switch'
import { FIELD_TYPE_LABEL, fieldKey, MAX_FIELDS } from './labels'
import type { TemplateFormValues } from './letterSchema'
import type { LetterFieldType } from './types'

export const NEW_FIELD_INPUT_ID = 'isian-baru'

const typeOptions = Object.entries(FIELD_TYPE_LABEL).map(([value, label]) => (
  <option key={value} value={value}>
    {label}
  </option>
))

/**
 * Daftar isian khusus templat. Kunci dibuat dari label saat isian ditambahkan dan tidak berubah
 * ketika labelnya diganti, sehingga `{{isian.<kunci>}}` di isi templat tetap cocok.
 */
export function FieldDefList({
  form,
  newLabel,
  onNewLabelChange,
  disabled,
}: {
  form: UseFormReturn<TemplateFormValues>
  /** Label yang sedang diketik; dipegang form agar simpan bisa menahannya. */
  newLabel: string
  onNewLabelChange: (label: string) => void
  disabled?: boolean
}) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'fields' })
  const [newType, setNewType] = useState<LetterFieldType>('text')
  const [newRequired, setNewRequired] = useState(false)
  const errors = form.formState.errors.fields

  const add = () => {
    const label = newLabel.trim()
    if (!label) return document.getElementById(NEW_FIELD_INPUT_ID)?.focus()
    const taken = form.getValues('fields').map((f) => f.key)
    append(
      { key: fieldKey(label, taken), label, type: newType, required: newRequired },
      { shouldFocus: false },
    )
    onNewLabelChange('')
    setNewType('text')
    setNewRequired(false)
  }

  return (
    <section aria-labelledby="isian-judul" className="space-y-3">
      <div>
        <h2 id="isian-judul" className="text-sm font-semibold">
          Isian
        </h2>
        <p className="text-sm text-muted">
          Diisi lewat formulir saat menulis surat. Pasang di isi templat lewat tombol Sisipkan.
        </p>
      </div>

      {fields.length > 0 && (
        <ul className="space-y-3">
          {fields.map((item, i) => (
            <li key={item.id} aria-label={`Isian {{isian.${item.key}}}`}>
              <Card className="space-y-3">
                <FormField label="Label" required error={errors?.[i]?.label?.message}>
                  <Input
                    autoComplete="off"
                    maxLength={80}
                    disabled={disabled}
                    {...form.register(`fields.${i}.label`)}
                  />
                </FormField>
                <p className="text-sm break-all text-muted">
                  <code className="text-primary">{`{{isian.${item.key}}}`}</code>
                </p>
                <FormField label="Jenis">
                  <Select disabled={disabled} {...form.register(`fields.${i}.type`)}>
                    {typeOptions}
                  </Select>
                </FormField>
                <Controller
                  control={form.control}
                  name={`fields.${i}.required`}
                  render={({ field }) => (
                    <Switch
                      checked={field.value}
                      onChange={field.onChange}
                      disabled={disabled}
                      label="Wajib diisi"
                    />
                  )}
                />
                <Button
                  variant="ghost"
                  className="text-danger-text"
                  disabled={disabled}
                  aria-label={`Hapus isian ${form.watch(`fields.${i}.label`)}`}
                  onClick={() => remove(i)}
                >
                  <Trash2 aria-hidden className="size-5" />
                  Hapus isian
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {fields.length >= MAX_FIELDS ? (
        <p className="text-sm text-muted">Maksimal {MAX_FIELDS} isian.</p>
      ) : (
        <div className="space-y-3 rounded-lg border border-dashed border-border p-3">
          <FormField label="Label isian baru">
            <Input
              id={NEW_FIELD_INPUT_ID}
              autoComplete="off"
              maxLength={80}
              placeholder="Contoh: Acara"
              disabled={disabled}
              value={newLabel}
              onChange={(e) => onNewLabelChange(e.target.value)}
              // Enter menambah isian, bukan menyimpan templat
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                add()
              }}
            />
          </FormField>
          <FormField label="Jenis isian baru">
            <Select
              disabled={disabled}
              value={newType}
              onChange={(e) => setNewType(e.target.value as LetterFieldType)}
            >
              {typeOptions}
            </Select>
          </FormField>
          <Switch
            checked={newRequired}
            onChange={setNewRequired}
            disabled={disabled}
            label="Isian baru wajib diisi"
          />
          <Button variant="secondary" block disabled={disabled} onClick={add}>
            <Plus aria-hidden className="size-5" />
            Tambah isian
          </Button>
        </div>
      )}
      {(errors?.message ?? errors?.root?.message) && (
        <p role="alert" className="text-sm font-medium text-danger-text">
          {errors?.message ?? errors?.root?.message}
        </p>
      )}
    </section>
  )
}
