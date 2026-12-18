import { ArrowLeftRight, CalendarSearch, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { Switch } from '@/components/ui/Switch'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useSchedule, useScheduleMutations } from '@/hooks/useSchedules'
import { ApiError } from '@/lib/api-mutator'
import { cn } from '@/lib/cn'
import { AssigneePicker } from './AssigneePicker'
import type { AssigneeMode } from './AssigneePicker'
import { dateOf, dayLabel, monthOf, timeOf, toZonedIso } from './datetime'
import { KIND_LABEL, KIND_OPTIONS, PRAYER_DEFAULT_TIME, PRAYER_LABEL, PRAYER_OPTIONS } from './labels'
import { scheduleSchema } from './scheduleSchema'
import type { ScheduleFormValues } from './scheduleSchema'
import { SwapSheet } from './SwapSheet'
import { assigneeOf } from './types'
import type { Assignee, Schedule } from './types'

const FORM_ID = 'schedule-form'

interface Conflict {
  detail: string
  scheduleId: string | null
}

/** Rincian jadwal yang bentrok + tautan ke jadwal itu + opsi tukar (ganti petugas jadwal itu). */
function ConflictNotice({
  conflict,
  timeZone,
  onGoto,
  onSwap,
}: {
  conflict: Conflict
  timeZone: string
  onGoto: () => void
  onSwap: (s: Schedule) => void
}) {
  const other = useSchedule(conflict.scheduleId ?? undefined)
  const box = useRef<HTMLDivElement>(null)
  // form panjang di dalam sheet: bawa pesan bentrok ke layar agar tidak terlewat
  useEffect(() => {
    if (typeof box.current?.scrollIntoView === 'function') box.current.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [conflict])
  const s = other.data?.data
  return (
    <div ref={box} role="alert" className="scroll-mt-2 space-y-3 rounded-md border border-danger bg-danger-soft p-3 text-danger-text">
      <p className="flex items-start gap-2 text-sm font-semibold">
        <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
        <span>
          Jadwal bentrok. <span className="font-medium">{conflict.detail}</span>
        </span>
      </p>
      {conflict.scheduleId &&
        (other.isLoading ? (
          <Skeleton className="h-14 w-full" />
        ) : s ? (
          <div className="rounded-sm bg-surface px-3 py-2 text-sm text-text">
            <p className="font-semibold">
              {KIND_LABEL[s.kind]} {PRAYER_LABEL[s.prayer]} · {assigneeOf(s)}
            </p>
            <p className="text-muted">
              {dayLabel(dateOf(s.starts_at, timeZone))}, {timeOf(s.starts_at, timeZone)}-{timeOf(s.ends_at, timeZone)}
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <Link
                to={`/jadwal?month=${monthOf(dateOf(s.starts_at, timeZone))}&day=${dateOf(s.starts_at, timeZone)}&slot=${s.id}`}
                onClick={onGoto}
                className="inline-flex min-h-(--size-btn) items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-base font-semibold text-text hover:bg-primary-soft"
              >
                <CalendarSearch aria-hidden className="size-5" />
                Lihat jadwal yang bentrok
              </Link>
              <Button variant="secondary" onClick={() => onSwap(s)}>
                <ArrowLeftRight aria-hidden className="size-5" />
                Tukar petugas
              </Button>
            </div>
          </div>
        ) : null)}
    </div>
  )
}

export interface ScheduleFormSheetProps {
  open: boolean
  onClose: () => void
  /** Bila ada = mode ubah; bila tidak = tambah. */
  schedule?: Schedule | null
  /** Tanggal awal untuk jadwal baru (`YYYY-MM-DD`). */
  defaultDate: string
  timeZone: string
}

function initial(schedule: Schedule | null | undefined, defaultDate: string, tz: string): ScheduleFormValues {
  if (schedule) {
    return {
      date: dateOf(schedule.starts_at, tz),
      prayer: schedule.prayer,
      kind: schedule.kind,
      start_time: timeOf(schedule.starts_at, tz),
      end_time: timeOf(schedule.ends_at, tz),
      topic: schedule.topic ?? '',
      notes: schedule.notes ?? '',
      cancelled: schedule.status === 'cancelled',
    }
  }
  const [s, e] = PRAYER_DEFAULT_TIME.maghrib
  return { date: defaultDate, prayer: 'maghrib', kind: 'imam', start_time: s, end_time: e, topic: '', notes: '', cancelled: false }
}

/** Sheet tambah/ubah jadwal. Galat SCHEDULE_CONFLICT (409) tampil inline dengan tautan dan opsi tukar. */
export function ScheduleFormSheet({ open, onClose, schedule, defaultDate, timeZone }: ScheduleFormSheetProps) {
  const { create, update } = useScheduleMutations()
  const form = useZodForm(scheduleSchema, { defaultValues: initial(schedule, defaultDate, timeZone) })
  const { errors } = form.formState
  const [mode, setMode] = useState<AssigneeMode>('member')
  const [member, setMember] = useState<Assignee | null>(null)
  const [externalName, setExternalName] = useState('')
  const [assigneeError, setAssigneeError] = useState<string>()
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [swapTarget, setSwapTarget] = useState<Schedule | null>(null)
  const timesTouched = useRef(false)
  const pending = create.isPending || update.isPending

  useEffect(() => {
    if (!open) return
    form.reset(initial(schedule, defaultDate, timeZone))
    timesTouched.current = !!schedule
    setConflict(null)
    setAssigneeError(undefined)
    if (schedule?.member_id) {
      setMode('member')
      setMember({ memberId: schedule.member_id, name: schedule.member_name ?? '' })
      setExternalName('')
    } else if (schedule) {
      setMode('external')
      setMember(null)
      setExternalName(schedule.assignee_name ?? '')
    } else {
      setMode('member')
      setMember(null)
      setExternalName('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, schedule?.id, defaultDate])

  const prayerReg = form.register('prayer')
  const currentAssignee = (): Assignee | null =>
    mode === 'member' ? member : externalName.trim() ? { memberId: null, name: externalName.trim() } : null

  const onSubmit = form.handleSubmit(async (v) => {
    const who = currentAssignee()
    if (!who) {
      setAssigneeError(mode === 'member' ? 'Pilih anggota sebagai petugas' : 'Nama petugas wajib diisi')
      return
    }
    setAssigneeError(undefined)
    setConflict(null)
    const body = {
      kind: v.kind,
      prayer: v.prayer,
      starts_at: toZonedIso(v.date, v.start_time, timeZone),
      ends_at: toZonedIso(v.date, v.end_time, timeZone),
      member_id: who.memberId,
      assignee_name: who.memberId ? null : who.name,
      topic: v.topic || null,
      notes: v.notes || null,
    }
    try {
      if (schedule) await update.mutateAsync({ id: schedule.id, data: { ...body, status: v.cancelled ? 'cancelled' : 'scheduled' } })
      else await create.mutateAsync({ data: body })
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SCHEDULE_CONFLICT') {
        setConflict({
          detail: err.detail,
          scheduleId: err.errors.find((f) => f.field === 'conflict_schedule_id')?.message ?? null,
        })
        return
      }
      applyApiErrors(form, err)
    }
  })

  // jadwal bentrok pada slot yang sama (jenis + waktu salat sama) -> petugas pilihan diteruskan ke sheet tukar
  const prefillFor = (s: Schedule): Assignee | null => {
    const v = form.getValues()
    return s.kind === v.kind && s.prayer === v.prayer ? currentAssignee() : null
  }

  return (
    <>
      <BottomSheet
        open={open && !swapTarget}
        onClose={onClose}
        title={schedule ? 'Ubah jadwal' : 'Tambah jadwal'}
        footer={
          <>
            <Button type="submit" form={FORM_ID} size="lg" loading={pending}>
              {schedule ? 'Simpan perubahan' : 'Simpan jadwal'}
            </Button>
            <Button variant="secondary" size="lg" onClick={onClose} disabled={pending}>
              Batal
            </Button>
          </>
        }
      >
        <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4 pb-2">
          {conflict && (
            <ConflictNotice
              conflict={conflict}
              timeZone={timeZone}
              onGoto={onClose}
              onSwap={(s) => setSwapTarget(s)}
            />
          )}

          <FormField label="Tanggal" required error={errors.date?.message}>
            <DateInput {...form.register('date')} />
          </FormField>

          <FormField label="Waktu salat" required error={errors.prayer?.message}>
            <Select
              {...prayerReg}
              onChange={(e) => {
                void prayerReg.onChange(e)
                if (!timesTouched.current) {
                  const [s, en] = PRAYER_DEFAULT_TIME[e.target.value as keyof typeof PRAYER_DEFAULT_TIME]
                  form.setValue('start_time', s, { shouldValidate: true })
                  form.setValue('end_time', en, { shouldValidate: true })
                }
              }}
            >
              {PRAYER_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Jam mulai" required error={errors.start_time?.message} hint="Terisi otomatis dari waktu salat">
              <Input
                type="time"
                {...form.register('start_time', { onChange: () => (timesTouched.current = true) })}
              />
            </FormField>
            <FormField label="Jam selesai" required error={errors.end_time?.message}>
              <Input type="time" {...form.register('end_time', { onChange: () => (timesTouched.current = true) })} />
            </FormField>
          </div>

          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">Sebagai</legend>
            <div role="radiogroup" aria-label="Sebagai" className="grid grid-cols-2 gap-1 rounded-md bg-border/50 p-1">
              {KIND_OPTIONS.map((o) => {
                const active = form.watch('kind') === o.value
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => form.setValue('kind', o.value, { shouldDirty: true })}
                    className={cn(
                      'min-h-(--size-btn) rounded-sm text-base font-semibold transition-colors',
                      active ? 'bg-surface text-primary shadow-sm' : 'text-muted hover:text-text',
                    )}
                  >
                    {o.label}
                  </button>
                )
              })}
            </div>
          </fieldset>

          <AssigneePicker
            mode={mode}
            onModeChange={(m) => {
              setMode(m)
              setAssigneeError(undefined)
            }}
            member={member}
            onMemberChange={setMember}
            externalName={externalName}
            onExternalNameChange={setExternalName}
            error={assigneeError}
          />

          <FormField label="Topik khutbah / catatan singkat" error={errors.topic?.message}>
            <Input maxLength={300} autoComplete="off" {...form.register('topic')} />
          </FormField>
          <FormField label="Catatan internal" error={errors.notes?.message}>
            <Textarea rows={3} maxLength={1000} {...form.register('notes')} />
          </FormField>

          {schedule && (
            <Switch
              checked={form.watch('cancelled')}
              onChange={(c) => form.setValue('cancelled', c, { shouldDirty: true })}
              label="Jadwal dibatalkan"
              hint="Slot tetap tercatat tetapi tidak dihitung bentrok."
            />
          )}
        </form>
      </BottomSheet>

      <SwapSheet
        open={!!swapTarget}
        onClose={() => setSwapTarget(null)}
        schedule={swapTarget}
        timeZone={timeZone}
        prefill={swapTarget ? prefillFor(swapTarget) : null}
        onSwapped={() => {
          const samaSlot = swapTarget ? prefillFor(swapTarget) !== null : false
          setSwapTarget(null)
          setConflict(null)
          if (samaSlot) onClose()
        }}
      />
    </>
  )
}

