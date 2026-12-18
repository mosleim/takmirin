import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/cn'

/** Kartu beranda berjudul; `to` = tautan "Lihat semua". `break-inside-avoid` agar kolom desktop tanpa celah. */
export function HomeSection({
  id,
  title,
  to,
  toLabel = 'Lihat semua',
  children,
  className,
}: {
  id: string
  title: string
  to?: string
  toLabel?: string
  children: ReactNode
  className?: string
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn('mb-4 break-inside-avoid rounded-lg border border-border bg-surface p-4 shadow-sm', className)}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id={id} className="text-base font-bold">
          {title}
        </h2>
        {to && (
          <Link to={to} className="-my-2 -mr-2 inline-flex min-h-11 items-center gap-0.5 rounded-md px-2 text-sm font-semibold text-primary hover:bg-primary-soft">
            {toLabel}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}
