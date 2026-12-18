import { Link } from 'react-router'
import { dayLabel, dateOf, timeOf } from '@/components/jadwal/datetime'
import { HomeSection } from './HomeSection'
import type { DashKajian } from './types'

export function KajianCard({ items, timezone }: { items: DashKajian[]; timezone: string }) {
  return (
    <HomeSection id="home-kajian" title="Kajian mendatang" to="/jadwal/kajian">
      {items.length === 0 ? (
        <p className="py-2 text-sm text-muted">Belum ada kajian yang dijadwalkan.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((k) => (
            <li key={k.id}>
              <Link to={`/jadwal/kajian/${k.id}`} className="block min-h-14 rounded-md py-2 hover:bg-primary-soft">
                <span className="block text-sm font-semibold">{k.title}</span>
                <span className="block text-xs text-muted">
                  {k.speaker_name} · {dayLabel(dateOf(k.starts_at, timezone), false)}, {timeOf(k.starts_at, timezone)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  )
}
