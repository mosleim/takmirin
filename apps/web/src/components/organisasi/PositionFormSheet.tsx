import { useEffect } from 'react'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useCreatePosition, useUpdatePosition } from '@/hooks/usePositions'
import type { Position, PositionCategory } from './types'

const schema = z.object({
  title: z.string().trim().min(1, 'Nama jabatan wajib diisi').max(200, 'Maksimal 200 karakter'),
  description: z.string().trim().max(1000, 'Maksimal 1000 karakter'),
  category: z.enum(['dewan', 'harian', 'seksi']),
})
const FORM_ID = 'position-form'
const CATEGORY_LABEL: Record<PositionCategory, string> = {
  dewan: 'Dewan',
  harian: 'Pengurus harian',
  seksi: 'Seksi',
}

export interface PositionFormSheetProps {
  open: boolean
  onClose: () => void
  periodId: string
  /** Induk untuk jabatan baru (null = jabatan teratas). */
  parent?: Position | null
  /** Urutan untuk jabatan baru (ditaruh paling akhir). */
  nextOrder?: number
  /** Bila ada = mode ubah. */
  position?: Position
}

export function PositionFormSheet({
  open,
  onClose,
  periodId,
  parent,
  nextOrder = 0,
  position,
}: PositionFormSheetProps) {
  const create = useCreatePosition()
  const update = useUpdatePosition()
  const form = useZodForm(schema, {
    defaultValues: { title: '', description: '', category: 'harian' },
  })
  const { errors } = form.formState
  const pending = create.isPending || update.isPending

  useEffect(() => {
    if (open)
      form.reset({
        title: position?.title ?? '',
        description: position?.description ?? '',
        // anak jabatan bawaannya sekelompok dengan induk
        category: position?.category ?? parent?.category ?? 'harian',
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, position?.id])

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (position)
        await update.mutateAsync({ id: position.id, data: values })
      else
        await create.mutateAsync({
          data: {
            title: values.title,
            category: values.category,
            ...(values.description ? { description: values.description } : {}),
            period_id: periodId,
            parent_id: parent?.id ?? null,
            sort_order: nextOrder,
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
      title={position ? 'Ubah jabatan' : parent ? `Tambah di bawah ${parent.title}` : 'Tambah jabatan'}
      footer={
        <>
          <Button type="submit" form={FORM_ID} size="lg" loading={pending}>
            Simpan
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={pending}>
            Batal
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4 pb-2">
        <FormField label="Nama jabatan" required hint="Contoh: Sekretaris" error={errors.title?.message}>
          <Input autoComplete="off" {...form.register('title')} />
        </FormField>
        <FormField label="Kelompok" error={errors.category?.message}>
          <Select {...form.register('category')}>
            {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Deskripsi" error={errors.description?.message}>
          <Textarea rows={3} {...form.register('description')} />
        </FormField>
      </form>
    </BottomSheet>
  )
}
