import { ChevronLeft, ChevronRight, LockKeyhole, Wallet } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { isMonth, monthLabel, monthOf, shiftMonth, todayIn } from '@/components/jadwal/datetime'
import { CashReportView } from '@/components/kas/CashReportView'
import { rupiah } from '@/components/kas/money'
import { useOrgSlug, usePublicPath } from '@/components/publik/usePublicRoute'
import { usePageMeta } from '@/components/publik/usePageMeta'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { usePublicCash } from '@/hooks/usePublicCash'
import { usePublicSite } from '@/hooks/usePublicSite'
import { ApiError } from '@/lib/api-mutator'
import { DEFAULT_TIMEZONE } from '@/lib/format'

/**
 * `/p/:orgSlug/laporan-kas`: saldo, ringkasan bulan (`?month=`), batang per kategori, daftar transaksi tanpa nama
 * donatur. Hanya bila setting publik ON; selain itu (404) tampil "Tidak tersedia".
 */
export function Component() {
  const orgSlug = useOrgSlug()
  const path = usePublicPath(orgSlug)
  const [search, setSearch] = useSearchParams()
  const today = todayIn(DEFAULT_TIMEZONE)
  const raw = search.get('month') ?? ''
  const month = isMonth(raw) ? raw : monthOf(today)
  const site = usePublicSite(orgSlug).data?.data
  const cash = usePublicCash(orgSlug, { period: 'monthly', month })
  const report = cash.data?.data
  usePageMeta(
    `Laporan kas${site ? ` — ${site.org.name}` : ''}`,
    `Laporan kas ${monthLabel(month)}${site ? ` ${site.org.name}` : ''}`,
  )

  const go = (m: string) => setSearch(m === monthOf(today) ? {} : { month: m }, { replace: true })
  const btn = 'grid size-11 shrink-0 place-items-center rounded-full border border-border bg-surface text-muted hover:bg-primary-soft'

  if (cash.error instanceof ApiError && (cash.error.status === 404 || cash.error.status === 422)) {
    // 404 tak membedakan "organisasi tidak ada" dan "tidak dipublikasikan": keduanya "Tidak tersedia".
    return (
      <EmptyState
        icon={LockKeyhole}
        title="Laporan kas tidak tersedia"
        description="Pengurus belum mempublikasikan laporan kas untuk umum, atau halaman ini tidak ada."
        action={
          <Link to={path()}>
            <Button size="lg">Ke beranda</Button>
          </Link>
        }
        className="py-20"
      />
    )
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:py-12">
      <h1 className="text-3xl font-bold tracking-tight">Laporan kas</h1>
      <p className="mt-1 text-base text-muted">Pemasukan dan pengeluaran kas masjid. Nama donatur tidak ditampilkan.</p>

      <section aria-label="Saldo kas" className="mt-6 rounded-lg border border-border bg-surface p-4 shadow-md">
        <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
          <Wallet aria-hidden className="size-4 text-primary" />
          Saldo akhir {monthLabel(month)}
        </p>
        {report ? (
          <p className="mt-1 text-3xl font-bold tracking-tight tabular" data-testid="public-balance">
            {rupiah(report.closing_balance)}
          </p>
        ) : (
          <Skeleton aria-label="Memuat saldo" className="mt-2 h-9 w-52" />
        )}
      </section>

      <div className="mt-6 flex items-center justify-between gap-2" role="group" aria-label="Pilih bulan">
        <button type="button" aria-label="Bulan sebelumnya" className={btn} onClick={() => go(shiftMonth(month, -1))}>
          <ChevronLeft aria-hidden className="size-6" />
        </button>
        <p aria-live="polite" className="min-w-0 flex-1 text-center text-lg font-bold">
          {monthLabel(month)}
        </p>
        <button type="button" aria-label="Bulan berikutnya" className={btn} onClick={() => go(shiftMonth(month, 1))}>
          <ChevronRight aria-hidden className="size-6" />
        </button>
      </div>

      <div className="mt-6">
        {cash.isLoading ? (
          <div aria-busy="true" aria-label="Memuat laporan kas" className="space-y-3">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : cash.error ? (
          <ErrorState title="Laporan kas tidak dapat dimuat" error={cash.error} onRetry={() => void cash.refetch()} />
        ) : report ? (
          <CashReportView report={report} />
        ) : null}
      </div>
    </div>
  )
}
