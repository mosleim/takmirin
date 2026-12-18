import { cn } from '@/lib/cn'
import { DAY_NAMES, DAY_SHORT, MONTH_NAMES, monthDays, weekdayOf } from './datetime'
import { KIND_LABEL, PRAYER_LABEL } from './labels'
import { assigneeOf } from './types'
import type { Schedule } from './types'

export interface MonthGridProps {
  month: string
  byDay: Record<string, Schedule[]>
  selected: string
  today: string
  onSelect: (date: string) => void
}

const MAX_CHIPS = 3

/** Grid bulan 7 kolom (md+): tiap sel menampilkan ringkasan slot; klik memilih tanggal. */
export function MonthGrid({ month, byDay, selected, today, onSelect }: MonthGridProps) {
  const days = monthDays(month)
  const lead = weekdayOf(days[0])
  return (
    <div role="group" aria-label="Kalender bulan" className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
      <div className="grid grid-cols-7 border-b border-border bg-bg text-center text-xs font-bold tracking-wide text-subtle uppercase">
        {DAY_SHORT.map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: lead }, (_, i) => (
          <div key={`pad${i}`} aria-hidden className="min-h-28 border-r border-b border-border bg-bg/50" />
        ))}
        {days.map((date, i) => {
          const items = byDay[date] ?? []
          const day = Number(date.slice(8))
          const isSel = date === selected
          return (
            <button
              key={date}
              type="button"
              aria-pressed={isSel}
              aria-label={`${DAY_NAMES[weekdayOf(date)]} ${day} ${MONTH_NAMES[Number(month.slice(5)) - 1]}, ${items.length > 0 ? `${items.length} jadwal` : 'tidak ada jadwal'}`}
              onClick={() => onSelect(date)}
              className={cn(
                'flex min-h-28 min-w-0 flex-col items-stretch gap-1 border-r border-b border-border p-1.5 text-left transition-colors hover:bg-primary-soft',
                (lead + i + 1) % 7 === 0 && 'border-r-0',
                isSel && 'bg-primary-soft ring-2 ring-primary ring-inset',
              )}
            >
              <span
                className={cn(
                  'grid size-7 place-items-center rounded-full text-sm font-bold tabular',
                  date === today ? 'bg-primary text-on-primary' : weekdayOf(date) === 5 ? 'text-primary' : '',
                )}
              >
                {day}
              </span>
              {items.slice(0, MAX_CHIPS).map((s) => (
                <span
                  key={s.id}
                  className={cn(
                    'truncate rounded-sm px-1.5 py-0.5 text-xs font-semibold',
                    s.kind === 'imam' ? 'bg-primary-soft text-primary' : 'bg-gold-soft text-gold-text',
                    isSel && 'bg-surface',
                  )}
                >
                  {KIND_LABEL[s.kind]} {PRAYER_LABEL[s.prayer]} · {assigneeOf(s)}
                </span>
              ))}
              {items.length > MAX_CHIPS && (
                <span className="px-1 text-xs font-semibold text-muted">+{items.length - MAX_CHIPS} lagi</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
