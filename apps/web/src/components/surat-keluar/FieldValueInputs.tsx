import type { FieldErrors, UseFormRegister } from 'react-hook-form'
import { FormField } from '@/components/form'
import { DateInput } from '@/components/ui/DateInput'
import { Input } from '@/components/ui/Input'
import { Textarea } from '@/components/ui/Textarea'
import type { LetterOutFormValues } from './letterSchema'
import type { LetterField } from './types'

/** Satu kontrol per isian khusus surat, sesuai jenisnya. Kewajiban diperiksa saat surat diajukan. */
export function FieldValueInputs({
  fields,
  register,
  errors,
}: {
  fields: LetterField[]
  register: UseFormRegister<LetterOutFormValues>
  errors?: FieldErrors<LetterOutFormValues>['field_values']
}) {
  if (fields.length === 0) return null
  return (
    <section aria-labelledby="isian-judul" className="space-y-4">
      <h2 id="isian-judul" className="text-sm font-semibold">
        Isian surat
      </h2>
      {fields.map((f) => {
        const props = register(`field_values.${f.key}`)
        return (
          <FormField
            key={`${f.key}:${f.type}`}
            label={f.label}
            required={f.required}
            error={errors?.[f.key]?.message}
            className="break-words"
          >
            {f.type === 'long_text' ? (
              <Textarea maxLength={2000} {...props} />
            ) : f.type === 'date' ? (
              <DateInput {...props} />
            ) : f.type === 'time' ? (
              <Input type="time" {...props} />
            ) : (
              <Input autoComplete="off" maxLength={2000} {...props} />
            )}
          </FormField>
        )
      })}
    </section>
  )
}
