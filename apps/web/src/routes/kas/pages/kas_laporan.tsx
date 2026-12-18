import { CalendarOff, ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { Link } from 'react-router'
import { isDate, isMonth, monthLabel, monthOf, shiftMonth, todayIn } from '@/components/jadwal/datetime'
import { CashReportView } from '@/components/kas/CashReportView'
import { PERIOD_ITEMS } from '@/components/kas/labels'
import type { CashPeriod } from '@/components/kas/types'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Tabs } from '@/components/ui/Tabs'
import { useCan } from '@/hooks/useCan'
import { useCashReport, useDownloadCashReportPdf } from '@/hooks/useCashReports'
import { useListParams } from '@/hooks/useListParams'
import { useOrganization } from '@/hooks/useOrganization'
import { ApiError } from '@/lib/api-mutator'

const PERIODS: CashPeriod[] = ['daily', 'monthly', 'ramadan']

export function Component() {
  const { timezone } = useOrganization()
  const canOrgWrite = useCan('org:write')
  const today = todayIn(timezone)
  const [params, setParams] = useListParams({ period: 'monthly', date: '', month: '', year: 0 })
  const period = (PERIODS as string[]).includes(params.period) ? (params.period as CashPeriod) : 'monthly'
  const date = isDate(params.date) ? params.date : today
  const month = isMonth(params.month) ? params.month : monthOf(today)
  const year = params.year >= 2000 && params.year <= 2100 ? params.year : Number(today.slice(0, 4))

  const query =
    period === 'daily' ? { period, date } : period === 'monthly' ? { period, month } : { period, year }
  const report = useCashReport(query)
  const pdf = useDownloadCashReportPdf()
  const data = report.data?.data
  const notSet = report.error instanceof ApiError && report.error.status === 404

  const navBtn = 'grid size-11 shrink-0 place-items-center rounded-full border border-border bg-surface text-muted hover:bg-primary-soft'
  const stepper = (label: string, prev: () => void, next: () => void, aria: string) => (
    <div className="flex items-center justify-between gap-2" role="group" aria-label={aria}>
      <button type="button" aria-label={`${aria} sebelumnya`} className={navBtn} onClick={prev}>
        <ChevronLeft aria-hidden className="size-6" />
      </button>
      <p aria-live="polite" className="min-w-0 flex-1 text-center text-lg font-bold">
        {label}
      </p>
      <button type="button" aria-label={`${aria} berikutnya`} className={navBtn} onClick={next}>
        <ChevronRight aria-hidden className="size-6" />
      </button>
    </div>
  )

  return (
    <>
      <PageHeader title="Laporan kas" description="Harian, bulanan, atau Ramadan" />

      <Tabs
        label="Jenis laporan"
        items={PERIOD_ITEMS}
        value={period}
        onChange={(p) => setParams({ period: p === 'monthly' ? '' : p })}
        className="mb-4"
      />

      <div className="mb-5">
        {period === 'daily' && (
          <label className="block space-y-1.5">
            <span className="block text-sm font-semibold">Tanggal</span>
            <DateInput value={date} max={today} onChange={(e) => e.target.value && setParams({ date: e.target.value })} />
          </label>
        )}
        {period === 'monthly' &&
          stepper(monthLabel(month), () => setParams({ month: shiftMonth(month, -1) }), () => setParams({ month: shiftMonth(month, 1) }), 'Bulan')}
        {period === 'ramadan' &&
          stepper(`Ramadan ${year}`, () => setParams({ year: year - 1 }), () => setParams({ year: year + 1 }), 'Tahun')}
      </div>

      {report.isLoading ? (
        <div aria-busy="true" aria-label="Memuat laporan" className="space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : notSet ? (
        <EmptyState
          icon={CalendarOff}
          title={`Rentang Ramadan ${year} belum diatur`}
          description="Admin perlu mengisi rentang tanggal Ramadan di pengaturan penomoran agar laporan ini dapat dibuat."
          action={
            canOrgWrite ? (
              <Link to="/pengaturan/penomoran">
                <Button variant="secondary">Buka pengaturan</Button>
              </Link>
            ) : undefined
          }
        />
      ) : report.error ? (
        <ErrorState title="Laporan tidak dapat dimuat" error={report.error} onRetry={() => void report.refetch()} />
      ) : data ? (
        <CashReportView report={data} />
      ) : null}

      <StickyActionBar>
        <Button size="lg" block className="md:w-auto" loading={pdf.isPending} disabled={!data} onClick={() => pdf.mutate(query)}>
          <Download aria-hidden className="size-5" />
          Unduh PDF
        </Button>
      </StickyActionBar>
    </>
  )
}
