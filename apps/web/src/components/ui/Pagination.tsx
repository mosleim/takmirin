import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface PaginationProps {
  page: number
  limit: number
  total: number
  onPageChange: (page: number) => void
  className?: string
}

export function Pagination({ page, limit, total, onPageChange, className }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, limit)))
  if (total === 0) return null
  const from = (page - 1) * limit + 1
  const to = Math.min(total, page * limit)
  const btn =
    'grid size-11 place-items-center rounded-md border border-border bg-surface text-text transition-colors hover:bg-primary-soft disabled:opacity-40 disabled:hover:bg-surface'
  return (
    <nav aria-label="Halaman" className={cn('flex items-center justify-between gap-3 py-2', className)}>
      <p className="text-sm text-muted tabular">
        {from}-{to} dari {total}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={btn}
          aria-label="Halaman sebelumnya"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <span className="min-w-16 text-center text-sm font-semibold tabular" aria-current="page">
          {page} / {pages}
        </span>
        <button
          type="button"
          className={btn}
          aria-label="Halaman berikutnya"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>
    </nav>
  )
}
