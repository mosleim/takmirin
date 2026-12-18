import { TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { Textarea } from '@/components/ui/Textarea'
import { useScheduleMutations } from '@/hooks/useSchedules'
import { ApiError } from '@/lib/api-mutator'
import { AssigneePicker } from './AssigneePicker'
import type { AssigneeMode } from './AssigneePicker'
import { dayLabel, dateOf, timeOf } from './datetime'
import { KIND_LABEL, PRAYER_LABEL } from './labels'
import { assigneeOf } from './types'
import type { Assignee, Schedule } from './types'

export interface SwapSheetProps {
  open: boolean
  onClose: () => void
  schedule: Schedule | null
  timeZone: string
  /** Petugas pengganti yang sudah terisi (mis. dari form yang bentrok). */
  prefill?: Assignee | null
  /** Dipanggil setelah petugas berhasil diganti. */
  onSwapped?: () => void
}

const FORM_ID = 'swap-form'

/** Ganti petugas satu slot dengan alasan (tercatat di riwayat dan memberi tahu petugas lama/baru). */
export function SwapSheet({ open, onClose, schedule, timeZone, prefill, onSwapped }: SwapSheetProps) {
  const { swap } = useScheduleMutations()
  const [mode, setMode] = useState<AssigneeMode>('member')
  const [member, setMember] = useState<Assignee | null>(null)
  const [externalName, setExternalName] = useState('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<{ assignee?: string; reason?: string; form?: string }>({})

  useEffect(() => {
    if (!open) return
    setErrors({})
    setReason('')
    if (prefill && !prefill.memberId) {
      setMode('external')
      setExternalName(prefill.name)
      setMember(null)
    } else {
      setMode('member')
      setMember(prefill ?? null)
      setExternalName('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, schedule?.id, prefill?.memberId, prefill?.name])

  if (!schedule) return null
  const current = assigneeOf(schedule)

  const submit = async () => {
    const next: typeof errors = {}
    const name = externalName.trim()
    if (mode === 'member' ? !member : !name) next.assignee = 'Pilih petugas pengganti'
    if (!reason.trim()) next.reason = 'Alasan penggantian wajib diisi'
    setErrors(next)
    if (next.assignee || next.reason) return
    try {
      await swap.mutateAsync({
        id: schedule.id,
        data: {
          reason: reason.trim(),
          new_member_id: mode === 'member' ? (member?.memberId ?? null) : null,
          new_assignee_name: mode === 'external' ? name : null,
        },
      })
      onClose()
      onSwapped?.()
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SCHEDULE_CONFLICT') setErrors({ form: err.detail })
      else if (err instanceof ApiError && err.errors.length > 0) {
        const f = err.errors[0]
        setErrors(f.field === 'reason' ? { reason: f.message } : { assignee: f.message })
      }
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Ganti petugas"
      description={`${KIND_LABEL[schedule.kind]} ${PRAYER_LABEL[schedule.prayer]} · ${dayLabel(dateOf(schedule.starts_at, timeZone), false)} pukul ${timeOf(schedule.starts_at, timeZone)}`}
      footer={
        <>
          <Button type="submit" form={FORM_ID} size="lg" loading={swap.isPending}>
            Ganti petugas
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={swap.isPending}>
            Batal
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        className="space-y-4 pb-2"
      >
        <p className="rounded-md bg-bg px-3 py-2 text-sm">
          Petugas saat ini: <strong className="font-semibold">{current}</strong>
        </p>
        {errors.form && (
          <p role="alert" className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm font-medium text-danger-text">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {errors.form}
          </p>
        )}
        <AssigneePicker
          mode={mode}
          onModeChange={setMode}
          member={member}
          onMemberChange={setMember}
          externalName={externalName}
          onExternalNameChange={setExternalName}
          error={errors.assignee}
        />
        <FormField label="Alasan penggantian" required error={errors.reason} hint="Contoh: petugas sakit atau ada keperluan keluarga.">
          <Textarea rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </form>
    </BottomSheet>
  )
}
