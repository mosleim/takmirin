import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller } from 'react-hook-form'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DateInput } from '@/components/ui/DateInput'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { Select } from '@/components/ui/Select'
import { Switch } from '@/components/ui/Switch'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useDonationPlanMutations } from '@/hooks/useDonationPlans'
import { useDonorsList } from '@/hooks/useDonors'
import { cn } from '@/lib/cn'
import { FREQUENCY_LABEL, PURPOSE_OPTIONS, WEEKDAYS } from './labels'
import { planSchema } from './schemas'
import type { PlanFormValues } from './schemas'
import type { DonationPlan, DonationPurpose, PlanFrequency } from './types'

const FORM_ID = 'plan-form'

function initial(p: DonationPlan | null | undefined, today: string): PlanFormValues {
  if (p) {
    return {
      donor_id: p.donor_id,
      amount: p.amount,
      frequency: p.frequency,
      day_of_week: p.day_of_week ?? 5,
      day_of_month: p.day_of_month ?? 1,
      start_on: p.start_on,
      end_on: p.end_on ?? '',
      purpose: (p.purpose ?? 'infaq') as PlanFormValues['purpose'],
      is_active: p.is_active,
    }
  }
  return {
    donor_id: '',
    amount: undefined as unknown as number,
    frequency: 'monthly',
    day_of_week: 5,
    day_of_month: 1,
    start_on: today,
    end_on: '',
    purpose: 'infaq',
    is_active: true,
  }
}

/** Sheet buat/ubah rencana donasi rutin (frekuensi, hari, mulai/selesai, saklar aktif) + hapus saat mengubah. */
export function PlanFormSheet({ open, onClose, plan, today }: { open: boolean; onClose: () => void; plan?: DonationPlan | null; today: string }) {
  const { create, update, remove } = useDonationPlanMutations()
  const donors = useDonorsList({ limit: 100, sort: 'name' })
  const form = useZodForm(planSchema, { defaultValues: initial(plan, today) })
  const { errors } = form.formState
  const freq = form.watch('frequency')
  const pending = create.isPending || update.isPending
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (open) form.reset(initial(plan, today))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan?.id, today])

  const onSubmit = form.handleSubmit(async (v) => {
    const body = {
      donor_id: v.donor_id,
      amount: v.amount,
      frequency: v.frequency as PlanFrequency,
      day_of_week: v.frequency === 'weekly' ? v.day_of_week : null,
      day_of_month: v.frequency === 'monthly' ? v.day_of_month : null,
      start_on: v.start_on,
      end_on: v.end_on || null,
      purpose: v.purpose as DonationPurpose,
      is_active: v.is_active,
    }
    try {
      if (plan) await update.mutateAsync({ id: plan.id, data: body })
      else await create.mutateAsync({ data: body })
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  const doDelete = async () => {
    if (!plan) return
    try {
      await remove.mutateAsync({ id: plan.id })
      setConfirmDelete(false)
      onClose()
    } catch {
      setConfirmDelete(false)
    }
  }

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title={plan ? 'Ubah donasi rutin' : 'Buat donasi rutin'}
        footer={
          <>
            <Button type="submit" form={FORM_ID} size="lg" loading={pending}>
              {plan ? 'Simpan perubahan' : 'Simpan donasi rutin'}
            </Button>
            {plan && (
              <Button variant="secondary" size="lg" onClick={() => setConfirmDelete(true)} disabled={pending}>
                <Trash2 aria-hidden className="size-5" />
                Hapus rencana
              </Button>
            )}
            <Button variant="ghost" size="lg" onClick={onClose} disabled={pending}>
              Batal
            </Button>
          </>
        }
      >
        <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4 pb-2">
          <FormField label="Donatur" required error={errors.donor_id?.message}>
            <Select {...form.register('donor_id')}>
              <option value="">Pilih donatur</option>
              {(donors.data?.data ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Jumlah per periode" required error={errors.amount?.message}>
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
          <FormField label="Frekuensi" required>
            {(a11y) => (
              <Controller
                control={form.control}
                name="frequency"
                render={({ field }) => (
                  <div id={a11y.id} role="radiogroup" aria-label="Frekuensi" className="grid grid-cols-2 gap-2">
                    {(['monthly', 'weekly'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        role="radio"
                        aria-checked={field.value === f}
                        onClick={() => field.onChange(f)}
                        className={cn(
                          'min-h-(--size-btn) rounded-md border px-4 text-base font-semibold transition-colors',
                          field.value === f ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface text-muted hover:bg-primary-soft',
                        )}
                      >
                        {FREQUENCY_LABEL[f]}
                      </button>
                    ))}
                  </div>
                )}
              />
            )}
          </FormField>
          {freq === 'weekly' ? (
            <FormField label="Hari" required error={errors.day_of_week?.message}>
              <Select {...form.register('day_of_week', { valueAsNumber: true })}>
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </Select>
            </FormField>
          ) : (
            <FormField label="Tanggal setiap bulan" required error={errors.day_of_month?.message} hint="Tanggal 1 sampai 28">
              <Select {...form.register('day_of_month', { valueAsNumber: true })}>
                {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          <FormField label="Tujuan" required error={errors.purpose?.message}>
            <Select {...form.register('purpose')}>
              {PURPOSE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Mulai" required error={errors.start_on?.message}>
              <DateInput {...form.register('start_on')} />
            </FormField>
            <FormField label="Selesai" error={errors.end_on?.message} hint="Opsional">
              <DateInput {...form.register('end_on')} />
            </FormField>
          </div>
          <Controller
            control={form.control}
            name="is_active"
            render={({ field }) => (
              <Switch checked={field.value} onChange={field.onChange} label="Aktif" hint="Rencana yang dijeda tidak membuat donasi menunggu baru." />
            )}
          />
        </form>
      </BottomSheet>
      <ConfirmDialog
        open={confirmDelete}
        title="Hapus donasi rutin ini?"
        description="Rencana dihapus dan tidak lagi membuat donasi menunggu konfirmasi. Donasi yang sudah dibuat tetap ada."
        confirmLabel="Ya, hapus"
        loading={remove.isPending}
        onConfirm={() => void doDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  )
}
