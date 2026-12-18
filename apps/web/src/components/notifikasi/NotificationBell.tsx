import { Bell } from 'lucide-react'
import { Link } from 'react-router'
import { useUnreadNotificationCount } from '@/hooks/useNotifications'

/** Lonceng dengan lencana jumlah belum dibaca (poll 60 dtk + saat fokus lewat hook). */
export function BellLink({ count }: { count: number }) {
  return (
    <Link
      to="/notifikasi"
      aria-label={count > 0 ? `Notifikasi, ${count} belum dibaca` : 'Notifikasi'}
      className="relative grid size-11 place-items-center rounded-full text-muted hover:bg-primary-soft"
    >
      <Bell aria-hidden className="size-6" />
      {count > 0 && (
        <span className="absolute top-1 right-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-xs leading-5 font-bold text-white tabular">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  )
}

/** Lonceng hidup: jumlah dari `useNotifications({unread_only:true})`. */
export function NotificationBell() {
  const { count } = useUnreadNotificationCount()
  return <BellLink count={count} />
}
