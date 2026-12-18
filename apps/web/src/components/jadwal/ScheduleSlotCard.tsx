import { ChevronRight, MessageSquareQuote } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { cn } from '@/lib/cn'
import { timeOf } from './datetime'
import { KIND_LABEL, PRAYER_LABEL } from './labels'
import { assigneeOf } from './types'
import type { Schedule } from './types'

export interface ScheduleSlotCardProps {
  schedule: Schedule
  timeZone: string
  /** Bila diisi, kartu menjadi tombol (aksi per slot untuk penulis). */
  onClick?: () => void
  highlighted?: boolean
}

/** Kartu satu slot jadwal: jam, waktu salat, peran (imam/khatib), petugas, topik. */
export function ScheduleSlotCard({ schedule: s, timeZone, onClick, highlighted }: ScheduleSlotCardProps) {
  const cancelled = s.status === 'cancelled'
  const name = assigneeOf(s)
  const body = (
    <>
      <div className="w-14 shrink-0 text-center tabular">
        <p className="text-lg leading-6 font-bold">{timeOf(s.starts_at, timeZone)}</p>
        <p className="text-xs text-subtle">{timeOf(s.ends_at, timeZone)}</p>
      </div>
      <span aria-hidden className={cn('w-1 shrink-0 self-stretch rounded-full', s.kind === 'imam' ? 'bg-primary' : 'bg-gold-500')} />
      <Avatar name={name} size="md" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={s.kind === 'imam' ? 'primary' : 'gold'}>{KIND_LABEL[s.kind]}</Badge>
          <span className="text-sm font-semibold">{PRAYER_LABEL[s.prayer]}</span>
          {cancelled && <Badge tone="danger">Dibatalkan</Badge>}
        </div>
        <p className={cn('mt-0.5 text-base font-semibold break-words', cancelled && 'text-muted line-through')}>{name}</p>
        {s.topic && (
          <p className="mt-0.5 flex items-start gap-1.5 text-sm text-muted">
            <MessageSquareQuote aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 break-words">{s.topic}</span>
          </p>
        )}
      </div>
      {onClick && <ChevronRight aria-hidden className="size-5 shrink-0 text-subtle" />}
    </>
  )
  const base = cn(
    'flex w-full items-center gap-3 rounded-lg border bg-surface p-3 text-left shadow-sm',
    highlighted ? 'border-primary ring-2 ring-primary/30' : 'border-border',
  )
  return onClick ? (
    <button
      type="button"
      id={`slot-${s.id}`}
      onClick={onClick}
      aria-label={`${KIND_LABEL[s.kind]} ${PRAYER_LABEL[s.prayer]}, ${name}, pukul ${timeOf(s.starts_at, timeZone)}. Buka aksi`}
      className={cn(base, 'min-h-16 transition-colors hover:bg-primary-soft active:scale-[0.99]')}
    >
      {body}
    </button>
  ) : (
    <div id={`slot-${s.id}`} className={base}>
      {body}
    </div>
  )
}
