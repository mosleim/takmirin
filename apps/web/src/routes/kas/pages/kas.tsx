import { ChevronLeft, ChevronRight, FileText, Receipt } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { daysInMonth, isMonth, monthLabel, monthOf, shiftMonth, todayIn } from '@/components/jadwal/datetime'
import { CashFormSheet } from '@/components/kas/CashFormSheet'
import { CashLedger } from '@/components/kas/CashLedger'
import { CashSummaryCard } from '@/components/kas/CashSummaryCard'
import { CATEGORY_OPTIONS, TYPE_OPTIONS } from '@/components/kas/labels'
import type { CashCategory, CashTransaction, CashType } from '@/components/kas/types'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { FilterChips } from '@/components/ui/FilterChips'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { SearchInput } from '@/components/ui/SearchInput'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useCan } from '@/hooks/useCan'
import { useCashSummary, useCashTransactions } from '@/hooks/useCash'
import { useListParams } from '@/hooks/useListParams'
import { useOrganization } from '@/hooks/useOrganization'

export function Component() {
  const navigate = useNavigate()
  const { timezone } = useOrganization()
  const canWrite = useCan('kas:write')
  const canReport = useCan('kas:report')
  const today = todayIn(timezone)
  const [params, setParams] = useListParams({ month: '', type: '', category: '', limit: 50 })
  const month = isMonth(params.month) ? params.month : monthOf(today)
  const [sheet, setSheet] = useState<{ type: CashType; tx: CashTransaction | null } | null>(null)

  const summary = useCashSummary()
  const query = useCashTransactions({
    page: params.page,
    limit: params.limit,
    q: params.q || undefined,
    type: (params.type || undefined) as CashType | undefined,
    category: (params.category || undefined) as CashCategory | undefined,
    from: `${month}-01`,
    to: `${month}-${String(daysInMonth(month)).padStart(2, '0')}`,
    sort: '-occurred_on',
  })
  const items = query.data?.data ?? []
  const meta = query.data?.meta
  const filtered = !!(params.q || params.type || params.category)
  const goMonth = (m: string) => setParams({ month: m === monthOf(today) ? '' : m })
  const navBtn = 'grid size-11 shrink-0 place-items-center rounded-full border border-border bg-surface text-muted hover:bg-primary-soft'

  return (
    <>
      <PageHeader
        title="Kas"
        description="Pemasukan, pengeluaran, dan saldo berjalan"
        actions={
          canReport && (
            <Button variant="secondary" onClick={() => navigate('/kas/laporan')}>
              <FileText aria-hidden className="size-5" />
              Laporan
            </Button>
          )
        }
      />

      <div className="sticky top-(--size-top-bar) z-10 -mx-4 bg-bg/95 px-4 pt-1 pb-3 backdrop-blur">
        {summary.error ? (
          <ErrorState className="py-4" title="Ringkasan tidak dapat dimuat" error={summary.error} onRetry={() => void summary.refetch()} />
        ) : (
          <CashSummaryCard summary={summary.data?.data} loading={summary.isLoading} />
        )}
      </div>

      <div className="mb-4 space-y-2">
        <div className="flex items-center justify-between gap-2" role="group" aria-label="Pilih bulan">
          <button type="button" aria-label="Bulan sebelumnya" className={navBtn} onClick={() => goMonth(shiftMonth(month, -1))}>
            <ChevronLeft aria-hidden className="size-6" />
          </button>
          <p aria-live="polite" className="min-w-0 flex-1 text-center text-lg font-bold">
            {monthLabel(month)}
          </p>
          <button type="button" aria-label="Bulan berikutnya" className={navBtn} onClick={() => goMonth(shiftMonth(month, 1))}>
            <ChevronRight aria-hidden className="size-6" />
          </button>
        </div>
        <SearchInput value={params.q} onChange={(q) => setParams({ q })} placeholder="Cari keterangan" label="Cari transaksi" />
        <FilterChips
          label="Filter jenis"
          options={TYPE_OPTIONS}
          value={params.type}
          onChange={(type) => setParams({ type })}
          allLabel="Semua"
        />
        <Select aria-label="Filter kategori" value={params.category} onChange={(e) => setParams({ category: e.target.value })}>
          <option value="">Semua kategori</option>
          {CATEGORY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </div>

      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat transaksi" className="space-y-3">
          <Skeleton className="h-4 w-40" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={filtered ? 'Transaksi tidak ditemukan' : `Belum ada transaksi ${monthLabel(month)}`}
          description={
            filtered
              ? 'Ubah kata kunci, jenis, atau kategori.'
              : canWrite
                ? 'Catat pemasukan atau pengeluaran pertama bulan ini lewat tombol di bawah.'
                : 'Belum ada pemasukan atau pengeluaran pada bulan ini.'
          }
        />
      ) : (
        <CashLedger
          items={items}
          onSelect={
            canWrite
              ? (it) => {
                  const tx = items.find((t) => t.id === it.id)
                  if (tx && tx.source === 'manual') setSheet({ type: tx.type, tx })
                }
              : undefined
          }
        />
      )}

      {meta && <Pagination page={meta.page} limit={meta.limit} total={meta.total} onPageChange={(page) => setParams({ page })} />}

      {canWrite && (
        <StickyActionBar className="flex-row md:flex-row md:justify-start">
          <Button size="lg" className="flex-1 md:flex-none" onClick={() => setSheet({ type: 'in', tx: null })}>
            + Pemasukan
          </Button>
          <Button
            size="lg"
            variant="secondary"
            className="flex-1 border-danger text-danger-text md:flex-none"
            onClick={() => setSheet({ type: 'out', tx: null })}
          >
            {'−'} Pengeluaran
          </Button>
        </StickyActionBar>
      )}

      <CashFormSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        type={sheet?.type ?? 'in'}
        tx={sheet?.tx}
        today={today}
      />
    </>
  )
}
