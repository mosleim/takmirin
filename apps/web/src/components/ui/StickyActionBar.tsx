import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/**
 * Bilah aksi utama lengket di bawah layar (satu tangan). Di dalam AppLayout ia berada di atas BottomNav
 * (lewat variabel --sticky-bottom); di luar layout (mis. login) menempel di dasar layar + safe-area.
 */
export function StickyActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'sticky bottom-(--sticky-bottom) z-20 -mx-4 mt-6 border-t border-border bg-surface/95 px-4 pt-3 backdrop-blur',
        'pb-[calc(0.75rem+var(--sticky-pad))] md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:pb-0 md:backdrop-blur-none',
        'flex flex-col gap-2 md:flex-row-reverse md:justify-start',
        className,
      )}
    >
      {children}
    </div>
  )
}
