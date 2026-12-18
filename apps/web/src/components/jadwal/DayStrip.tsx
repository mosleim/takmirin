import { useEffect, useRef } from 'react'
import { cn } from '@/lib/cn'
import { DAY_NAMES, DAY_SHORT, MONTH_NAMES, monthDays, weekdayOf } from './datetime'

export interface DayStripProps {
  month: string
  /** Jumlah slot per tanggal (penanda titik bila > 0). */
  counts: Record<string, number>
  selected: string
  today: string
  onSelect: (date: string) => void
}

/** Strip hari sebulan yang bisa digeser (scroll-snap) dengan penanda titik pada hari berjadwal. Khusus mobile. */
export function DayStrip({ month, counts, selected, today, onSelect }: DayStripProps) {
  const ref = useRef<HTMLDivElement>(null)

  // pusatkan hari terpilih (atau hari ini) saat bulan/pilihan berubah
  useEffect(() => {
    const box = ref.current
    const el = box?.querySelector<HTMLElement>('[aria-pressed="true"], [data-today="true"]')
    if (box && el && typeof box.scrollTo === 'function') {
      box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' })
    }
  }, [month, selected])

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Pilih tanggal"
      className="scrollbar-none -mx-4 flex snap-x snap-mandatory gap-1.5 overflow-x-auto px-4 py-1"
    >
      {monthDays(month).map((date) => {
        const wd = weekdayOf(date)
        const n = counts[date] ?? 0
        const day = Number(date.slice(8))
        const isSel = date === selected
        return (
          <button
            key={date}
            type="button"
            aria-pressed={isSel}
            data-today={date === today || undefined}
            aria-label={`${DAY_NAMES[wd]} ${day} ${MONTH_NAMES[Number(month.slice(5)) - 1]}, ${n > 0 ? `${n} jadwal` : 'tidak ada jadwal'}${date === today ? ', hari ini' : ''}`}
            onClick={() => onSelect(date)}
            className={cn(
              'flex min-h-16 w-12 shrink-0 snap-center flex-col items-center justify-center gap-0.5 rounded-lg border text-center transition-colors',
              isSel
                ? 'border-primary bg-primary text-on-primary'
                : date === today
                  ? 'border-primary bg-primary-soft'
                  : 'border-border bg-surface hover:bg-primary-soft',
            )}
          >
            <span className={cn('text-xs font-semibold', isSel ? 'text-on-primary' : wd === 5 ? 'text-primary' : 'text-subtle')}>
              {DAY_SHORT[wd]}
            </span>
            <span className="text-base leading-5 font-bold tabular">{day}</span>
            <span aria-hidden className={cn('size-1.5 rounded-full', n > 0 ? (isSel ? 'bg-on-primary' : 'bg-primary') : 'bg-transparent')} />
          </button>
        )
      })}
    </div>
  )
}
