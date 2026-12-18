import { useEffect } from 'react'
import { FormField } from '@/components/form'
import { dateOf, timeOf, toZonedIso } from '@/components/jadwal/datetime'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useKajianMutations } from '@/hooks/useKajian'
import { KAJIAN_STATUS_OPTIONS } from './labels'
import { kajianSchema } from './kajianSchema'
import type { KajianFormValues } from './kajianSchema'
import type { Kajian } from './types'

const FORM_ID = 'kajian-form'

function initial(k: Kajian | null | undefined, defaultDate: string, tz: string): KajianFormValues {
  if (k) {
    return {
      title: k.title,
      speaker_name: k.speaker_name,
      category: k.category ?? '',
      location: k.location ?? '',
      description: k.description ?? '',
      date: dateOf(k.starts_at, tz),
      start_time: timeOf(k.starts_at, tz),
      end_time: k.ends_at ? timeOf(k.ends_at, tz) : '',
      status: k.status,
    }
  }
  return { title: '', speaker_name: '', category: '', location: '', description: '', date: defaultDate, start_time: '19:30', end_time: '', status: 'scheduled' }
}

export interface KajianFormSheetProps {
  open: boolean
  onClose: () => void
  kajian?: Kajian | null
  defaultDate: string
  timeZone: string
  /** Dipanggil dengan id kajian setelah dibuat (mis. untuk membuka detail). */
  onCreated?: (id: string) => void
}

/** Sheet tambah/ubah kajian. */
export function KajianFormSheet({ open, onClose, kajian, defaultDate, timeZone, onCreated }: KajianFormSheetProps) {
  const { create, update } = useKajianMutations()
  const form = useZodForm(kajianSchema, { defaultValues: initial(kajian, defaultDate, timeZone) })
  const { errors } = form.formState
  const pending = create.isPending || update.isPending

  useEffect(() => {
    if (open) form.reset(initial(kajian, defaultDate, timeZone))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kajian?.id, defaultDate])

  const onSubmit = form.handleSubmit(async (v) => {
    const body = {
      title: v.title,
      speaker_name: v.speaker_name,
      category: v.category,
      location: v.location,
      description: v.description,
      starts_at: toZonedIso(v.date, v.start_time, timeZone),
      ends_at: v.end_time ? toZonedIso(v.date, v.end_time, timeZone) : null,
    }
    try {
      if (kajian) await update.mutateAsync({ id: kajian.id, data: { ...body, status: v.status } })
      else {
        const res = await create.mutateAsync({ data: body })
        onCreated?.(res.data.id)
      }
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={kajian ? 'Ubah kajian' : 'Tambah kajian'}
      footer={
        <>
          <Button type="submit" form={FORM_ID} size="lg" loading={pending}>
            {kajian ? 'Simpan perubahan' : 'Simpan kajian'}
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={pending}>
            Batal
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4 pb-2">
        <FormField label="Judul kajian" required error={errors.title?.message}>
          <Input autoComplete="off" maxLength={300} {...form.register('title')} />
        </FormField>
        <FormField label="Pemateri" required error={errors.speaker_name?.message}>
          <Input autoComplete="off" maxLength={200} placeholder="Contoh: Ustaz Ahmad Fauzi" {...form.register('speaker_name')} />
        </FormField>
        <FormField label="Tanggal" required error={errors.date?.message}>
          <DateInput {...form.register('date')} />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Jam mulai" required error={errors.start_time?.message}>
            <Input type="time" {...form.register('start_time')} />
          </FormField>
          <FormField label="Jam selesai" error={errors.end_time?.message} hint="Boleh dikosongkan">
            <Input type="time" {...form.register('end_time')} />
          </FormField>
        </div>
        <FormField label="Kategori" error={errors.category?.message} hint="Contoh: Tafsir, Fiqih, Akhlak">
          <Input autoComplete="off" maxLength={100} {...form.register('category')} />
        </FormField>
        <FormField label="Lokasi" error={errors.location?.message}>
          <Input autoComplete="off" maxLength={300} placeholder="Contoh: Ruang utama masjid" {...form.register('location')} />
        </FormField>
        <FormField label="Deskripsi" error={errors.description?.message}>
          <Textarea rows={4} maxLength={5000} {...form.register('description')} />
        </FormField>
        {kajian && (
          <FormField label="Status" error={errors.status?.message}>
            <Select {...form.register('status')}>
              {KAJIAN_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </FormField>
        )}
      </form>
    </BottomSheet>
  )
}
