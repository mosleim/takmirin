import { WifiOff } from 'lucide-react'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

/** Pita peringatan saat tidak ada sambungan internet. */
export function OfflineBanner() {
  const online = useOnlineStatus()
  if (online) return null
  return (
    <div role="status" className="bg-warning-soft text-warning-text">
      <p className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2 text-sm font-semibold">
        <WifiOff aria-hidden className="size-4 shrink-0" />
        Anda sedang offline. Data yang tampil mungkin belum terbaru.
      </p>
    </div>
  )
}
