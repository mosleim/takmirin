import { CalendarDays, MapPin, UserRound, Users } from 'lucide-react'
import { dateOf, dayLabel, timeOf } from '@/components/jadwal/datetime'
import { Badge } from '@/components/ui/Badge'
import { cn } from '@/lib/cn'
import { KAJIAN_STATUS_LABEL, KAJIAN_STATUS_TONE } from './labels'
import type { KajianListItem } from './types'

export function PosterThumb({ src, className }: { src: string | null; className?: string }) {
  return src ? (
    <img src={src} alt="" loading="lazy" className={cn('shrink-0 rounded-md bg-bg object-cover', className)} />
  ) : (
    <span aria-hidden className={cn('grid shrink-0 place-items-center rounded-md bg-primary-soft text-primary', className)}>
      <CalendarDays className="size-7" />
    </span>
  )
}

/** Kartu kajian (daftar internal): poster kecil, judul, pemateri, waktu, lokasi, status. */
export function KajianCard({ kajian: k, timeZone }: { kajian: KajianListItem; timeZone: string }) {
  return (
    <div className="flex w-full gap-3 rounded-lg border border-border bg-surface p-3 text-left shadow-sm">
      <PosterThumb src={k.poster_url} className="size-20" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={KAJIAN_STATUS_TONE[k.status]}>{KAJIAN_STATUS_LABEL[k.status]}</Badge>
          {k.category && <Badge>{k.category}</Badge>}
        </div>
        <p className="mt-1 line-clamp-2 text-base font-semibold break-words">{k.title}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
          <UserRound aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 truncate">{k.speaker_name}</span>
        </p>
        <p className="mt-0.5 text-sm text-muted tabular">
          {dayLabel(dateOf(k.starts_at, timeZone), false)} · {timeOf(k.starts_at, timeZone)}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted">
          {k.location && (
            <span className="flex min-w-0 items-center gap-1.5">
              <MapPin aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 truncate">{k.location}</span>
            </span>
          )}
          {k.status === 'done' && k.attendance_count !== null && (
            <span className="flex items-center gap-1.5 tabular">
              <Users aria-hidden className="size-4 shrink-0" />
              {k.attendance_count} jamaah
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
