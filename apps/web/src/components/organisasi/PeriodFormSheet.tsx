import { useEffect } from 'react'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { Input } from '@/components/ui/Input'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useCreatePeriod, useUpdatePeriod } from '@/hooks/usePeriods'
import type { Period } from './types'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal wajib diisi')
const schema = z
  .object({
    name: z.string().trim().min(1, 'Nama periode wajib diisi').max(200, 'Maksimal 200 karakter'),
    start_date: date,
    end_date: date,
  })
  .refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, {
    path: ['end_date'],
    message: 'Tanggal selesai tidak boleh sebelum tanggal mulai',
  })

const FORM_ID = 'period-form'
const empty = { name: '', start_date: '', end_date: '' }

export function PeriodFormSheet({
  open,
  onClose,
  period,
}: {
  open: boolean
  onClose: () => void
  period?: Period
}) {
  const create = useCreatePeriod()
  const update = useUpdatePeriod()
  const form = useZodForm(schema, { defaultValues: empty })
  const { errors } = form.formState
  const pending = create.isPending || update.isPending

  useEffect(() => {
    if (open)
      form.reset(
        period
          ? { name: period.name, start_date: period.start_date, end_date: period.end_date }
          : empty,
      )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, period?.id])

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (period) await update.mutateAsync({ id: period.id, data: values })
      else await create.mutateAsync({ data: values })
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={period ? 'Ubah periode' : 'Tambah periode'}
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
        <FormField label="Nama periode" required hint="Contoh: Kepengurusan 2026-2028" error={errors.name?.message}>
          <Input autoComplete="off" {...form.register('name')} />
        </FormField>
        <FormField label="Tanggal mulai" required error={errors.start_date?.message}>
          <DateInput {...form.register('start_date')} />
        </FormField>
        <FormField label="Tanggal selesai" required error={errors.end_date?.message}>
          <DateInput {...form.register('end_date')} />
        </FormField>
      </form>
    </BottomSheet>
  )
}
