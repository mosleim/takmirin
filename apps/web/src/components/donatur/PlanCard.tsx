import { CalendarClock, Repeat } from 'lucide-react'
import { rupiah } from '@/components/kas/money'
import { Badge } from '@/components/ui/Badge'
import { Switch } from '@/components/ui/Switch'
import { formatDate } from '@/lib/format'
import { FREQUENCY_LABEL, PURPOSE_LABEL, WEEKDAYS } from './labels'
import type { DonationPlan, DonationPurpose } from './types'

export function scheduleText(p: DonationPlan): string {
  if (p.frequency === 'weekly') return `Setiap hari ${WEEKDAYS[p.day_of_week ?? 0]}`
  return `Setiap tanggal ${p.day_of_month ?? 1}`
}

/** Kartu rencana donasi rutin: donatur, jumlah, jadwal, rentang, saklar aktif (tulis hanya dengan izin). */
export function PlanCard({
  plan: p,
  canWrite,
  onToggle,
  onEdit,
  toggling,
}: {
  plan: DonationPlan
  canWrite: boolean
  onToggle: (p: DonationPlan, active: boolean) => void
  onEdit: (p: DonationPlan) => void
  toggling?: boolean
}) {
  const purpose = PURPOSE_LABEL[p.purpose as DonationPurpose] ?? p.purpose
  return (
    <article className="rounded-lg border border-border bg-surface p-3 shadow-sm" aria-label={`Donasi rutin ${p.donor_name ?? ''}`}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
          <Repeat className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold break-words">{p.donor_name}</p>
          <p className="mt-0.5 text-sm text-muted">
            {FREQUENCY_LABEL[p.frequency]} · {scheduleText(p)}
            {purpose ? ` · ${purpose}` : ''}
          </p>
        </div>
        <p className="shrink-0 text-right text-base font-bold tabular">{rupiah(p.amount)}</p>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
        <CalendarClock aria-hidden className="size-4 shrink-0" />
        Mulai {formatDate(p.start_on)}
        {p.end_on ? ` sampai ${formatDate(p.end_on)}` : ', tanpa batas akhir'}
      </p>
      {p.last_generated_on && <p className="mt-0.5 text-sm text-muted">Terakhir dibuat {formatDate(p.last_generated_on)}</p>}
      <div className="mt-1 flex items-center justify-between gap-3 border-t border-border pt-1">
        {canWrite ? (
          <>
            <Switch
              className="min-w-0 flex-1"
              checked={p.is_active}
              disabled={toggling}
              onChange={(v) => onToggle(p, v)}
              label={p.is_active ? 'Aktif' : 'Dijeda'}
            />
            <button
              type="button"
              onClick={() => onEdit(p)}
              className="min-h-(--size-btn) shrink-0 rounded-md px-3 text-base font-semibold text-primary hover:bg-primary-soft"
              aria-label={`Ubah donasi rutin ${p.donor_name ?? ''}`.trim()}
            >
              Ubah
            </button>
          </>
        ) : (
          <Badge tone={p.is_active ? 'success' : 'neutral'}>{p.is_active ? 'Aktif' : 'Dijeda'}</Badge>
        )}
      </div>
    </article>
  )
}
