import { MessageSquareQuote } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { cn } from '@/lib/cn'
import { dayLabel, groupByDay, timeOf } from './datetime'
import { KIND_LABEL, PRAYER_LABEL } from './labels'
import type { PublicScheduleItem } from './types'

/** Jadwal imam & khatib per hari untuk situs publik (hanya nama petugas, tanpa catatan internal). */
export function PublicScheduleList({ items, timeZone, today }: { items: PublicScheduleItem[]; timeZone: string; today: string }) {
  const groups = groupByDay(items, (s) => s.starts_at, timeZone)
  return (
    <div className="space-y-6">
      {groups.map(([date, slots]) => (
        <section key={date} aria-labelledby={`pub-${date}`}>
          <h2
            id={`pub-${date}`}
            className="mb-2 flex items-center gap-2 text-sm font-bold tracking-wide text-subtle uppercase"
          >
            {dayLabel(date, false)}
            {date === today && <Badge tone="primary">Hari ini</Badge>}
          </h2>
          <ul className="grid gap-2 md:grid-cols-2">
            {slots.map((s, i) => (
              <li
                key={`${s.starts_at}-${s.kind}-${s.prayer}-${i}`}
                className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3 shadow-sm"
              >
                <div className="w-14 shrink-0 text-center tabular">
                  <p className="text-lg leading-6 font-bold">{timeOf(s.starts_at, timeZone)}</p>
                  <p className="text-xs text-subtle">{timeOf(s.ends_at, timeZone)}</p>
                </div>
                <span aria-hidden className={cn('w-1 shrink-0 self-stretch rounded-full', s.kind === 'imam' ? 'bg-primary' : 'bg-gold-500')} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={s.kind === 'imam' ? 'primary' : 'gold'}>{KIND_LABEL[s.kind]}</Badge>
                    <span className="text-sm font-semibold">{PRAYER_LABEL[s.prayer]}</span>
                  </div>
                  <p className="mt-0.5 text-base font-semibold break-words">{s.assignee_name}</p>
                  {s.topic && (
                    <p className="mt-0.5 flex items-start gap-1.5 text-sm text-muted">
                      <MessageSquareQuote aria-hidden className="mt-0.5 size-4 shrink-0" />
                      <span className="min-w-0 break-words">{s.topic}</span>
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
