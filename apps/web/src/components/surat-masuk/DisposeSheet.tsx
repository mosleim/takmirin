import { useEffect, useState } from 'react'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useCreateDisposition } from '@/hooks/useDispositions'
import { PRIORITY_LABEL } from './labels'
import { RecipientPicker } from './RecipientPicker'
import { todayISO } from './letterSchema'

const FORM_ID = 'dispose-form'

export const disposeSchema = z.object({
  to_user_id: z.string().min(1, 'Pilih penerima disposisi'),
  instruction: z
    .string()
    .trim()
    .min(1, 'Instruksi wajib diisi')
    .max(2000, 'Maksimal 2000 karakter'),
  priority: z.enum(['biasa', 'segera', 'penting']),
  due_date: z
    .string()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Tanggal tidak valid')
    .refine((v) => v === '' || v >= todayISO(), 'Tenggat tidak boleh sebelum hari ini'),
})
type Values = z.infer<typeof disposeSchema>
const empty: Values = { to_user_id: '', instruction: '', priority: 'biasa', due_date: '' }

export interface DisposeSheetProps {
  open: boolean
  onClose: () => void
  letterId: string
}

/** Sheet "Disposisikan": pilih penerima (pencarian), instruksi, prioritas, tenggat. */
export function DisposeSheet({ open, onClose, letterId }: DisposeSheetProps) {
  const create = useCreateDisposition()
  const form = useZodForm(disposeSchema, { defaultValues: empty })
  const [name, setName] = useState('')
  const { errors } = form.formState

  useEffect(() => {
    if (open) {
      form.reset(empty)
      setName('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await create.mutateAsync({
        id: letterId,
        data: {
          to_user_id: v.to_user_id,
          instruction: v.instruction,
          priority: v.priority,
          due_date: v.due_date || null,
        },
      })
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Disposisikan surat"
      description="Penerima akan mendapat notifikasi dan dapat menandai dibaca atau selesai."
      footer={
        <>
          <Button type="submit" form={FORM_ID} size="lg" loading={create.isPending}>
            Kirim disposisi
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={create.isPending}>
            Batal
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4 pb-2">
        <FormField label="Penerima" required error={errors.to_user_id?.message}>
          {(a11y) => (
            <RecipientPicker
              {...a11y}
              value={form.watch('to_user_id')}
              selectedName={name}
              onChange={(uid, n) => {
                setName(n)
                form.setValue('to_user_id', uid, { shouldValidate: true })
              }}
            />
          )}
        </FormField>
        <FormField label="Instruksi" required error={errors.instruction?.message}>
          <Textarea
            rows={3}
            placeholder="Contoh: Mohon hadir mewakili takmir."
            {...form.register('instruction')}
          />
        </FormField>
        <FormField label="Prioritas" required error={errors.priority?.message}>
          <Select {...form.register('priority')}>
            {Object.entries(PRIORITY_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Tenggat" hint="Boleh dikosongkan." error={errors.due_date?.message}>
          <DateInput min={todayISO()} {...form.register('due_date')} />
        </FormField>
      </form>
    </BottomSheet>
  )
}
