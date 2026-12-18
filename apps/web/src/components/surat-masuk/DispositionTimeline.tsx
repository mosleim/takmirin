import { ArrowRight, CalendarClock, MessageSquareText } from 'lucide-react'
import { formatDate, formatDateTime } from '@/lib/format'
import { DispositionStatusBadge, PriorityBadge } from './LetterBadges'
import type { Disposition } from './types'

/** Garis waktu disposisi (lama ke baru). Penerima disposisi milik pengguna diberi tanda "Untuk Anda". */
export function DispositionTimeline({ items, meId }: { items: Disposition[]; meId?: string }) {
  return (
    <ol
      aria-label="Garis waktu disposisi"
      className="relative space-y-4 border-l-2 border-border pl-5"
    >
      {items.map((d) => (
        <li key={d.id} className="relative">
          <span
            aria-hidden
            className="absolute top-1.5 -left-[1.6rem] size-3 rounded-full border-2 border-surface bg-primary ring-2 ring-primary-soft"
          />
          <div className="rounded-lg border border-border bg-surface p-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
              <span className="break-words">{d.from_user_name}</span>
              <ArrowRight aria-hidden className="size-4 shrink-0 text-muted" />
              <span className="break-words">{d.to_user_name}</span>
              {meId && d.to_user_id === meId && (
                <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary">
                  Untuk Anda
                </span>
              )}
            </div>
            <p className="mt-2 text-base break-words whitespace-pre-line">{d.instruction}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <PriorityBadge priority={d.priority} />
              <DispositionStatusBadge status={d.status} />
              {d.due_date && (
                <span className="inline-flex items-center gap-1 text-xs text-muted">
                  <CalendarClock aria-hidden className="size-4" />
                  Tenggat {formatDate(d.due_date)}
                </span>
              )}
            </div>
            {d.note && (
              <p className="mt-2 flex gap-2 rounded-md bg-bg p-2 text-sm text-muted">
                <MessageSquareText aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span className="break-words">{d.note}</span>
              </p>
            )}
            <p className="mt-2 text-xs text-muted">
              Dikirim {formatDateTime(d.created_at)}
              {d.completed_at && <> · Selesai {formatDateTime(d.completed_at)}</>}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}
