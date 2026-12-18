import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller } from 'react-hook-form'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Input } from '@/components/ui/Input'
import { Switch } from '@/components/ui/Switch'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useDonorMutations } from '@/hooks/useDonors'
import { donorSchema } from './schemas'
import type { DonorFormValues } from './schemas'
import type { Donor } from './types'

const FORM_ID = 'donor-form'

function initial(d?: Donor | null): DonorFormValues {
  return {
    name: d?.name ?? '',
    phone: d?.phone ?? '',
    email: d?.email ?? '',
    address: d?.address ?? '',
    notes: d?.notes ?? '',
    is_anonymous: d?.is_anonymous ?? false,
  }
}

export interface DonorFormSheetProps {
  open: boolean
  onClose: () => void
  donor?: Donor | null
  onCreated?: (id: string) => void
  /** Dipanggil setelah donatur dihapus (mis. kembali ke daftar). */
  onDeleted?: () => void
}

/** Sheet tambah/ubah donatur (+ hapus saat mengubah). */
export function DonorFormSheet({ open, onClose, donor, onCreated, onDeleted }: DonorFormSheetProps) {
  const { create, update, remove } = useDonorMutations()
  const form = useZodForm(donorSchema, { defaultValues: initial(donor) })
  const { errors } = form.formState
  const [confirmDelete, setConfirmDelete] = useState(false)
  const pending = create.isPending || update.isPending

  useEffect(() => {
    if (open) form.reset(initial(donor))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, donor?.id])

  const onSubmit = form.handleSubmit(async (v) => {
    const body = {
      name: v.name,
      phone: v.phone || null,
      email: v.email || null,
      address: v.address || null,
      notes: v.notes || null,
      is_anonymous: v.is_anonymous,
    }
    try {
      if (donor) await update.mutateAsync({ id: donor.id, data: body })
      else onCreated?.((await create.mutateAsync({ data: body })).data.id)
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  const doDelete = async () => {
    if (!donor) return
    try {
      await remove.mutateAsync({ id: donor.id })
      setConfirmDelete(false)
      onClose()
      onDeleted?.()
    } catch {
      setConfirmDelete(false) // toast oleh hook (mis. masih ada donasi menunggu)
    }
  }

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title={donor ? 'Ubah donatur' : 'Tambah donatur'}
        footer={
          <>
            <Button type="submit" form={FORM_ID} size="lg" loading={pending}>
              {donor ? 'Simpan perubahan' : 'Simpan donatur'}
            </Button>
            {donor && (
              <Button variant="secondary" size="lg" onClick={() => setConfirmDelete(true)} disabled={pending}>
                <Trash2 aria-hidden className="size-5" />
                Hapus donatur
              </Button>
            )}
            <Button variant="ghost" size="lg" onClick={onClose} disabled={pending}>
              Batal
            </Button>
          </>
        }
      >
        <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4 pb-2">
          <FormField label="Nama donatur" required error={errors.name?.message}>
            <Input autoComplete="off" maxLength={200} {...form.register('name')} />
          </FormField>
          <FormField label="Telepon / WhatsApp" error={errors.phone?.message}>
            <Input type="tel" inputMode="tel" autoComplete="off" maxLength={20} placeholder="0812xxxxxxxx" {...form.register('phone')} />
          </FormField>
          <FormField label="Email" error={errors.email?.message}>
            <Input type="email" autoComplete="off" maxLength={254} {...form.register('email')} />
          </FormField>
          <FormField label="Alamat" error={errors.address?.message}>
            <Textarea rows={2} maxLength={500} {...form.register('address')} />
          </FormField>
          <FormField label="Catatan" error={errors.notes?.message}>
            <Textarea rows={2} maxLength={1000} {...form.register('notes')} />
          </FormField>
          <Controller
            control={form.control}
            name="is_anonymous"
            render={({ field }) => (
              <Switch
                checked={field.value}
                onChange={field.onChange}
                label="Sembunyikan nama (Hamba Allah)"
                hint="Nama dan kontak hanya terlihat oleh Bendahara, Ketua, dan Admin."
              />
            )}
          />
        </form>
      </BottomSheet>
      <ConfirmDialog
        open={confirmDelete}
        title="Hapus donatur ini?"
        description="Donatur dihapus dari daftar. Riwayat donasi yang sudah diterima tetap tersimpan di kas. Donatur yang masih punya donasi menunggu konfirmasi tidak dapat dihapus."
        confirmLabel="Ya, hapus"
        loading={remove.isPending}
        onConfirm={() => void doDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  )
}
