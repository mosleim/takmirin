import { ArrowLeftRight, Bell, CalendarClock } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatDateTime } from '@/lib/format'
import type { AppNotification } from './types'

const ICONS: Record<string, LucideIcon> = {
  schedule_h1: CalendarClock,
  schedule_swap: ArrowLeftRight,
}

/** Hanya tautan internal (diawali "/", bukan "//") yang boleh dibuka dari notifikasi. */
export function internalLink(link: string | null | undefined): string | null {
  return link && link.startsWith('/') && !link.startsWith('//') ? link : null
}

export interface NotificationItemProps {
  notification: AppNotification
  timeZone: string
  onOpen: (n: AppNotification) => void
}

/** Satu baris notifikasi: ikon, judul, isi, waktu, penanda belum dibaca. Seluruh baris adalah tombol. */
export function NotificationItem({ notification: n, timeZone, onOpen }: NotificationItemProps) {
  const unread = n.read_at === null
  const Icon = ICONS[n.type] ?? Bell
  return (
    <button
      type="button"
      onClick={() => onOpen(n)}
      aria-label={`${unread ? 'Belum dibaca. ' : ''}${n.title}`}
      className={cn(
        'flex min-h-16 w-full items-start gap-3 rounded-lg border p-3 text-left shadow-sm transition-colors active:scale-[0.99]',
        unread ? 'border-primary/40 bg-primary-soft' : 'border-border bg-surface hover:bg-primary-soft',
      )}
    >
      <span
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-full',
          unread ? 'bg-primary text-on-primary' : 'bg-bg text-muted',
        )}
      >
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-base break-words', unread ? 'font-bold' : 'font-semibold')}>{n.title}</span>
        <span className="mt-0.5 block text-sm break-words text-muted">{n.body}</span>
        <span className="mt-1 block text-xs text-subtle tabular">{formatDateTime(n.created_at, timeZone)}</span>
      </span>
      {unread && <span aria-hidden className="mt-2 size-2.5 shrink-0 rounded-full bg-primary" />}
    </button>
  )
}
