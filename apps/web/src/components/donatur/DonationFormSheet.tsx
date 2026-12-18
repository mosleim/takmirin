import { useEffect } from 'react'
import { Controller } from 'react-hook-form'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { Input } from '@/components/ui/Input'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { Select } from '@/components/ui/Select'
import { Switch } from '@/components/ui/Switch'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useDonationMutations } from '@/hooks/useDonations'
import { useDonorsList } from '@/hooks/useDonors'
import { METHOD_OPTIONS, PURPOSE_OPTIONS } from './labels'
import { donationSchema } from './schemas'
import type { DonationFormValues } from './schemas'
import type { Donation, DonationMethod, DonationPurpose } from './types'

const FORM_ID = 'donation-form'

function initial(d: Donation | null | undefined, today: string, donorId?: string): DonationFormValues {
  if (d) {
    return {
      donor_id: d.donor_id ?? '',
      donor_name: d.donor_id ? '' : d.donor_name,
      amount: d.amount,
      method: d.method,
      purpose: d.purpose,
      received: d.status === 'received',
      received_on: d.received_on ?? '',
      due_on: d.due_on ?? '',
      note: d.note ?? '',
      is_anonymous: d.is_anonymous,
    }
  }
  return {
    donor_id: donorId ?? '',
    donor_name: '',
    amount: undefined as unknown as number,
    method: 'tunai',
    purpose: 'infaq',
    received: true,
    received_on: today,
    due_on: '',
    note: '',
    is_anonymous: false,
  }
}

export interface DonationFormSheetProps {
  open: boolean
  onClose: () => void
  donation?: Donation | null
  today: string
  /** Donatur terpilih awal (mis. dari halaman detail donatur). */
  donorId?: string
}

/** Sheet catat/ubah donasi: pilih donatur atau ketik nama, jumlah, metode, tujuan, tanggal, "Hamba Allah". */
export function DonationFormSheet({ open, onClose, donation, today, donorId }: DonationFormSheetProps) {
  const { create, update } = useDonationMutations()
  const donors = useDonorsList({ limit: 100, sort: 'name' })
  const form = useZodForm(donationSchema, { defaultValues: initial(donation, today, donorId) })
  const { errors } = form.formState
  const pending = create.isPending || update.isPending
  const editing = !!donation
  const received = form.watch('received')
  const donorSel = form.watch('donor_id')
  const donorList = donors.data?.data ?? []

  useEffect(() => {
    if (open) form.reset(initial(donation, today, donorId))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, donation?.id, today, donorId])

  const onSubmit = form.handleSubmit(async (v) => {
    const common = {
      amount: v.amount,
      method: v.method as DonationMethod,
      purpose: v.purpose as DonationPurpose,
      note: v.note,
      is_anonymous: v.is_anonymous,
      ...(v.donor_id ? { donor_id: v.donor_id } : { donor_name: v.donor_name }),
    }
    try {
      if (donation) {
        await update.mutateAsync({
          id: donation.id,
          data: {
            ...common,
            ...(donation.status === 'received' ? { received_on: v.received_on } : { due_on: v.due_on || null }),
          },
        })
      } else {
        await create.mutateAsync({
          data: { ...common, ...(v.received ? { received_on: v.received_on } : v.due_on ? { due_on: v.due_on } : {}) },
        })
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
      title={editing ? 'Ubah donasi' : 'Catat donasi'}
      footer={
        <>
          <Button type="submit" form={FORM_ID} size="lg" loading={pending}>
            {editing ? 'Simpan perubahan' : received ? 'Simpan & terima donasi' : 'Simpan donasi'}
          </Button>
          <Button variant="ghost" size="lg" onClick={onClose} disabled={pending}>
            Batal
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4 pb-2">
        <FormField label="Donatur" hint="Pilih dari daftar, atau kosongkan dan ketik nama di bawah.">
          <Select {...form.register('donor_id')}>
            <option value="">Donatur lain (ketik nama)</option>
            {donorList.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </FormField>
        {!donorSel && (
          <FormField label="Nama donatur" required error={errors.donor_name?.message}>
            <Input autoComplete="off" maxLength={200} {...form.register('donor_name')} />
          </FormField>
        )}
        <FormField label="Jumlah" required error={errors.amount?.message}>
          {(a11y) => (
            <Controller
              control={form.control}
              name="amount"
              render={({ field }) => (
                <MoneyInput
                  {...a11y}
                  value={field.value ?? null}
                  onChange={(v) => field.onChange(v ?? undefined)}
                  onBlur={field.onBlur}
                  placeholder="0"
                  className="min-h-14 text-2xl font-bold"
                />
              )}
            />
          )}
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Metode" required error={errors.method?.message}>
            <Select {...form.register('method')}>
              {METHOD_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Tujuan" required error={errors.purpose?.message}>
            <Select {...form.register('purpose')}>
              {PURPOSE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        {!editing && (
          <Controller
            control={form.control}
            name="received"
            render={({ field }) => (
              <Switch
                checked={field.value}
                onChange={field.onChange}
                label="Sudah diterima"
                hint="Matikan bila baru janji atau menunggu transfer; konfirmasi nanti."
              />
            )}
          />
        )}
        {(received || donation?.status === 'received') && (
          <FormField label="Tanggal diterima" required error={errors.received_on?.message}>
            <DateInput max={today} {...form.register('received_on')} />
          </FormField>
        )}
        {!received && donation?.status !== 'received' && (
          <FormField label="Jatuh tempo" error={errors.due_on?.message} hint="Opsional">
            <DateInput {...form.register('due_on')} />
          </FormField>
        )}
        <FormField label="Catatan" error={errors.note?.message}>
          <Textarea rows={2} maxLength={1000} {...form.register('note')} />
        </FormField>
        <Controller
          control={form.control}
          name="is_anonymous"
          render={({ field }) => (
            <Switch
              checked={field.value}
              onChange={field.onChange}
              label="Sembunyikan nama (Hamba Allah)"
              hint="Di laporan dan bagi pengurus lain nama tampil Hamba Allah. Kwitansi tetap memakai nama asli."
            />
          )}
        />
      </form>
    </BottomSheet>
  )
}
