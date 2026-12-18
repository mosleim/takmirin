import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/cn'
import { rupiah } from './money'
import type { CashSummary } from './types'

function Stat({ tone, label, value, sign }: { tone: 'in' | 'out'; label: string; value: number; sign: string }) {
  const Icon = tone === 'in' ? ArrowDownLeft : ArrowUpRight
  return (
    <div className="min-w-0 flex-1 rounded-md bg-bg px-3 py-2">
      <p className="flex items-center gap-1 text-xs font-semibold text-muted">
        <Icon aria-hidden className={cn('size-4 shrink-0', tone === 'in' ? 'text-success-text' : 'text-danger-text')} />
        {label}
      </p>
      <p className={cn('text-sm font-bold tabular md:text-base', tone === 'in' ? 'text-success-text' : 'text-danger-text')}>
        {sign}
        {rupiah(value)}
      </p>
    </div>
  )
}

/** Ringkasan kas: saldo besar + masuk/keluar bulan berjalan. Dipakai lengket di atas daftar. */
export function CashSummaryCard({ summary, loading, className }: { summary?: CashSummary; loading?: boolean; className?: string }) {
  return (
    <section
      aria-label="Ringkasan kas"
      className={cn('rounded-lg border border-border bg-surface p-3 shadow-md md:p-4', className)}
    >
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Saldo kas</p>
      {loading || !summary ? (
        <Skeleton aria-label="Memuat saldo" className="mt-1 h-8 w-48" />
      ) : (
        <p className="text-2xl font-bold tracking-tight tabular md:text-3xl" data-testid="cash-balance">
          {rupiah(summary.balance)}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        {loading || !summary ? (
          <>
            <Skeleton className="h-12 flex-1" />
            <Skeleton className="h-12 flex-1" />
          </>
        ) : (
          <>
            <Stat tone="in" label="Masuk bulan ini" value={summary.month_in} sign="+" />
            <Stat tone="out" label="Keluar bulan ini" value={summary.month_out} sign={'−'} />
          </>
        )}
      </div>
    </section>
  )
}
