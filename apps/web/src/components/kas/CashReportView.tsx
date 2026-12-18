import { Receipt } from 'lucide-react'
import { dayLabel } from '@/components/jadwal/datetime'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { cn } from '@/lib/cn'
import { CashLedger } from './CashLedger'
import { CategoryBars } from './CategoryBars'
import { PERIOD_LABEL } from './labels'
import { rupiah } from './money'
import type { CashReport, PublicCashReport } from './types'

function Figure({ label, value, tone, sign }: { label: string; value: number; tone?: 'in' | 'out'; sign?: string }) {
  return (
    <div className="min-w-0 rounded-md bg-bg px-3 py-2.5">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p
        className={cn(
          'text-base font-bold tabular md:text-lg',
          tone === 'in' && 'text-success-text',
          tone === 'out' && 'text-danger-text',
        )}
      >
        {sign}
        {rupiah(value)}
      </p>
    </div>
  )
}

/** Rentang laporan: satu hari atau "dari s.d. sampai". */
export function rangeLabel(r: { from: string; to: string }): string {
  return r.from === r.to ? dayLabel(r.from) : `${dayLabel(r.from)} s.d. ${dayLabel(r.to)}`
}

/** Pratinjau laporan kas (internal dan publik): ringkasan, batang per kategori, daftar transaksi. */
export function CashReportView({ report }: { report: CashReport | PublicCashReport }) {
  return (
    <div className="space-y-5">
      <Card>
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Laporan kas {PERIOD_LABEL[report.period].toLowerCase()}</p>
        <p className="mt-0.5 text-base font-bold">{rangeLabel(report)}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Figure label="Saldo awal" value={report.opening_balance} />
          <Figure label="Saldo akhir" value={report.closing_balance} />
          <Figure label="Total pemasukan" value={report.total_in} tone="in" sign="+" />
          <Figure label="Total pengeluaran" value={report.total_out} tone="out" sign={'−'} />
        </div>
      </Card>

      <Card className="grid gap-5 md:grid-cols-2">
        <CategoryBars title="Pemasukan per kategori" type="in" rows={report.by_category} />
        <CategoryBars title="Pengeluaran per kategori" type="out" rows={report.by_category} />
      </Card>

      <section aria-label="Daftar transaksi">
        <h2 className="mb-2 text-lg font-bold">Transaksi ({report.transactions.length})</h2>
        {report.transactions.length === 0 ? (
          <Card padded={false}>
            <EmptyState icon={Receipt} title="Tidak ada transaksi" description="Belum ada pemasukan atau pengeluaran pada rentang ini." />
          </Card>
        ) : (
          <CashLedger items={report.transactions} />
        )}
      </section>
    </div>
  )
}
