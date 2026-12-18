import { Clock, MapPin, UserRound } from 'lucide-react'
import { dateOf, dayLabel, timeOf } from '@/components/jadwal/datetime'
import { Badge } from '@/components/ui/Badge'
import { KAJIAN_STATUS_LABEL, KAJIAN_STATUS_TONE } from './labels'
import { PosterThumb } from './KajianCard'
import type { PublicKajian } from './types'

/** Kartu kajian untuk situs publik: poster, judul, pemateri, waktu, lokasi. */
export function PublicKajianCard({ kajian: k, timeZone }: { kajian: PublicKajian; timeZone: string }) {
  const end = k.ends_at ? `-${timeOf(k.ends_at, timeZone)}` : ''
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
      {k.poster_url ? (
        <img src={k.poster_url} alt={`Poster kajian ${k.title}`} loading="lazy" className="aspect-[4/3] w-full bg-bg object-cover" />
      ) : (
        <PosterThumb src={null} className="aspect-[4/3] w-full rounded-none" />
      )}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={KAJIAN_STATUS_TONE[k.status]}>{KAJIAN_STATUS_LABEL[k.status]}</Badge>
          {k.category && <Badge>{k.category}</Badge>}
        </div>
        <h3 className="text-lg leading-snug font-bold break-words">{k.title}</h3>
        <ul className="space-y-1 text-sm text-muted">
          <li className="flex items-center gap-2">
            <UserRound aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 break-words">{k.speaker_name}</span>
          </li>
          <li className="flex items-center gap-2 tabular">
            <Clock aria-hidden className="size-4 shrink-0" />
            {dayLabel(dateOf(k.starts_at, timeZone))}, {timeOf(k.starts_at, timeZone)}
            {end}
          </li>
          {k.location && (
            <li className="flex items-center gap-2">
              <MapPin aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 break-words">{k.location}</span>
            </li>
          )}
        </ul>
        {k.description && <p className="line-clamp-3 text-sm break-words">{k.description}</p>}
      </div>
    </article>
  )
}

