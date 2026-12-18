import { cn } from '@/lib/cn'
import { CATEGORY_LABEL } from './labels'
import { rupiah } from './money'
import type { CashCategoryTotal, CashType } from './types'

/**
 * Diagram batang horizontal sederhana (CSS) per kategori untuk satu jenis. Panjang batang = porsi terhadap
 * kategori terbesar; nilai ditulis sebagai teks sehingga tidak bergantung pada warna.
 */
export function CategoryBars({ title, type, rows }: { title: string; type: CashType; rows: CashCategoryTotal[] }) {
  const own = rows.filter((r) => r.type === type && r.total > 0).sort((a, b) => b.total - a.total)
  const max = own[0]?.total ?? 0
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-sm font-bold text-muted">{title}</h3>
      {own.length === 0 ? (
        <p className="text-sm text-muted">Belum ada data.</p>
      ) : (
        <ul className="space-y-2.5">
          {own.map((r) => (
            <li key={`${r.type}-${r.category}`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-semibold">{CATEGORY_LABEL[r.category]}</span>
                <span className="shrink-0 font-bold tabular">{rupiah(r.total)}</span>
              </div>
              <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-border/60" aria-hidden>
                <div
                  className={cn('h-full rounded-full', type === 'in' ? 'bg-success' : 'bg-danger')}
                  style={{ width: `${Math.max(3, Math.round((r.total / max) * 100))}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
