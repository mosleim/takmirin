import { useEffect } from 'react'
import { Badge } from '@/components/ui/Badge'
import { cn } from '@/lib/cn'
import { dayLabel, groupByDay } from './datetime'
import { ScheduleSlotCard } from './ScheduleSlotCard'
import type { Schedule } from './types'

export interface AgendaListProps {
  items: Schedule[]
  timeZone: string
  today: string
  /** Tanggal yang digulir ke tampilan dan disorot. */
  selected?: string
  /** Slot yang disorot (mis. dari tautan bentrok). */
  highlightId?: string
  onSlotClick?: (s: Schedule) => void
}

/** Agenda harian: hari-hari berjadwal dalam bulan sebagai daftar, urut menaik. */
export function AgendaList({ items, timeZone, today, selected, highlightId, onSlotClick }: AgendaListProps) {
  const groups = groupByDay(items, (s) => s.starts_at, timeZone)

  useEffect(() => {
    const el = highlightId ? document.getElementById(`slot-${highlightId}`) : selected ? document.getElementById(`day-${selected}`) : null
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [selected, highlightId, items.length])

  return (
    <div className="space-y-5">
      {groups.map(([date, slots]) => (
        <section
          key={date}
          id={`day-${date}`}
          aria-labelledby={`h-${date}`}
          className="scroll-mt-32 lg:scroll-mt-20"
        >
          <h2
            id={`h-${date}`}
            className={cn(
              'mb-2 flex items-center gap-2 text-sm font-bold tracking-wide uppercase',
              date === selected ? 'text-primary' : 'text-subtle',
            )}
          >
            {dayLabel(date, false)}
            {date === today && <Badge tone="primary">Hari ini</Badge>}
          </h2>
          <ul className="space-y-2">
            {slots.map((s) => (
              <li key={s.id}>
                <ScheduleSlotCard
                  schedule={s}
                  timeZone={timeZone}
                  highlighted={s.id === highlightId}
                  onClick={onSlotClick ? () => onSlotClick(s) : undefined}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
