import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Card } from './Card'
import { ErrorState } from './ErrorState'
import { Skeleton } from './Skeleton'
import { useIsMd } from './useMediaQuery'

export interface DataColumn<T> {
  key: string
  header: string
  render: (item: T) => ReactNode
  className?: string
}

export interface DataListProps<T> {
  items: T[]
  columns: DataColumn<T>[]
  /** Tampilan kartu di mobile. */
  renderCard: (item: T) => ReactNode
  rowKey: (item: T) => string
  onRowClick?: (item: T) => void
  isLoading?: boolean
  error?: unknown
  onRetry?: () => void
  /** Ditampilkan bila `items` kosong (biasanya `EmptyState`). */
  empty?: ReactNode
  className?: string
}

/** Kartu di mobile (< md), tabel di `md+`. Menangani empat keadaan: memuat, kosong, galat, terisi. */
export function DataList<T>({
  items,
  columns,
  renderCard,
  rowKey,
  onRowClick,
  isLoading,
  error,
  onRetry,
  empty,
  className,
}: DataListProps<T>) {
  const isMd = useIsMd()

  if (isLoading) {
    return (
      <div className={cn('space-y-3', className)} aria-busy="true" aria-label="Memuat daftar">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} className="space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </Card>
        ))}
      </div>
    )
  }
  if (error) return <ErrorState error={error} onRetry={onRetry} className={className} />
  if (items.length === 0) return <div className={className}>{empty}</div>

  if (!isMd) {
    return (
      <ul className={cn('space-y-3', className)}>
        {items.map((item) => (
          <li key={rowKey(item)}>
            {onRowClick ? (
              <button
                type="button"
                onClick={() => onRowClick(item)}
                className="block w-full rounded-lg text-left active:scale-[0.99]"
              >
                {renderCard(item)}
              </button>
            ) : (
              renderCard(item)
            )}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className={cn('overflow-x-auto rounded-lg border border-border bg-surface shadow-sm', className)}>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border bg-bg text-xs text-muted uppercase">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn('px-4 py-3 font-semibold', c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((item) => (
            <tr
              key={rowKey(item)}
              onClick={onRowClick ? () => onRowClick(item) : undefined}
              className={cn(onRowClick && 'cursor-pointer hover:bg-primary-soft')}
            >
              {columns.map((c) => (
                <td key={c.key} className={cn('px-4 py-3 align-middle', c.className)}>
                  {c.render(item)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
