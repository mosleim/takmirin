import { ArrowDownLeft, ArrowUpRight, Paperclip } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { cn } from '@/lib/cn'
import { CATEGORY_LABEL } from './labels'
import { rupiah, signedRupiah } from './money'
import type { LedgerItem } from './types'

/** Satu baris transaksi: ikon masuk/keluar, kategori, deskripsi, jumlah bertanda +/−, saldo setelahnya. */
export function CashRow({ item, onClick }: { item: LedgerItem; onClick?: () => void }) {
  const isIn = item.type === 'in'
  const Icon = isIn ? ArrowDownLeft : ArrowUpRight
  const body = (
    <>
      <span
        aria-hidden
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-full',
          isIn ? 'bg-success-soft text-success-text' : 'bg-danger-soft text-danger-text',
        )}
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-base font-semibold">{CATEGORY_LABEL[item.category]}</span>
          {item.source === 'donation' && <Badge tone="gold">Donasi</Badge>}
          {item.attachment_url && (
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <Paperclip aria-hidden className="size-3.5" />
              Nota
            </span>
          )}
        </span>
        {item.description && <span className="mt-0.5 line-clamp-2 block text-sm break-words text-muted">{item.description}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className={cn('block text-base font-bold tabular', isIn ? 'text-success-text' : 'text-danger-text')}>
          <span className="sr-only">{isIn ? 'Pemasukan ' : 'Pengeluaran '}</span>
          {signedRupiah(item.type, item.amount)}
        </span>
        {item.balance_after !== undefined && (
          <span className="block text-xs text-muted tabular">Saldo {rupiah(item.balance_after)}</span>
        )}
      </span>
    </>
  )
  const cls = 'flex min-h-16 w-full items-center gap-3 px-3 py-3 text-left'
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, 'hover:bg-primary-soft active:bg-primary-soft')}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}
