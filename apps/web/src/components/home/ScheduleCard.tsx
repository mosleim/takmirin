import { Link } from 'react-router'
import { PRAYER_LABEL, KIND_LABEL } from '@/components/jadwal/labels'
import { dayLabel, dateOf, timeOf } from '@/components/jadwal/datetime'
import { Badge } from '@/components/ui/Badge'
import { HomeSection } from './HomeSection'
import type { DashSchedule } from './types'

export function ScheduleCard({ items, timezone }: { items: DashSchedule[]; timezone: string }) {
  return (
    <HomeSection id="home-jadwal" title="Jadwal terdekat" to="/jadwal">
      {items.length === 0 ? (
        <p className="py-2 text-sm text-muted">Belum ada jadwal imam atau khatib dalam 7 hari ke depan.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.slice(0, 5).map((s) => (
            <li key={s.id}>
              <Link to="/jadwal" className="flex min-h-14 items-center gap-3 rounded-md py-2 hover:bg-primary-soft">
                <span className="w-16 shrink-0 text-center">
                  <span className="block text-base font-bold tabular">{timeOf(s.starts_at, timezone)}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                    {PRAYER_LABEL[s.prayer]} · {s.assignee_name ?? 'Belum ada petugas'}
                  </span>
                  <span className="block truncate text-xs text-muted">{dayLabel(dateOf(s.starts_at, timezone), false)}</span>
                </span>
                <Badge tone={s.kind === 'khatib' ? 'gold' : 'primary'}>{KIND_LABEL[s.kind]}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  )
}
