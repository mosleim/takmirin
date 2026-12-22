import { CalendarX2, ChevronLeft, ChevronRight } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { isMonth, monthLabel, monthOf, shiftMonth, todayIn } from '@/components/jadwal/datetime'
import { PublicScheduleList } from '@/components/jadwal/PublicScheduleList'
import { PublicNotFound } from '@/components/publik/PublicNotFound'
import { useOrgSlug, usePublicPath } from '@/components/publik/usePublicRoute'
import { usePageMeta } from '@/components/publik/usePageMeta'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { usePublicMasjid } from '@/hooks/usePublicMasjid'
import { usePublicSite } from '@/hooks/usePublicSite'
import { ApiError } from '@/lib/api-mutator'
import { DEFAULT_TIMEZONE } from '@/lib/format'

/** `/p/:orgSlug/jadwal`: jadwal imam & khatib bulan berjalan (navigasi bulan lewat `?month=`), tanpa login. */
export function Component(props: { orgSlug?: string }) {
  const routeSlug = useOrgSlug()
  const orgSlug = props.orgSlug ?? routeSlug
  const path = usePublicPath(orgSlug)
  const [search, setSearch] = useSearchParams()
  const today = todayIn(DEFAULT_TIMEZONE)
  const raw = search.get('month') ?? ''
  const month = isMonth(raw) ? raw : monthOf(today)
  const { schedules } = usePublicMasjid(orgSlug, { month })
  const site = usePublicSite(orgSlug).data?.data
  const items = schedules.data?.data.items ?? []
  usePageMeta(
    `Jadwal imam & khatib${site ? ` — ${site.org.name}` : ''}`,
    `Jadwal imam dan khatib ${monthLabel(month)}${site ? ` di ${site.org.name}` : ''}`,
  )

  const go = (m: string) =>
    setSearch(m === monthOf(today) ? {} : { month: m }, { replace: true })
  const btn =
    'grid size-11 shrink-0 place-items-center rounded-full border border-border bg-surface text-muted hover:bg-primary-soft'

  if (schedules.error instanceof ApiError && (schedules.error.status === 404 || schedules.error.status === 422)) {
    return <PublicNotFound homePath={path()} what="Jadwal" />
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:py-12">
      <h1 className="text-3xl font-bold tracking-tight">Jadwal imam & khatib</h1>
      <p className="mt-1 text-base text-muted">Petugas salat berjamaah dan khutbah Jumat.</p>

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
        {schedules.isLoading ? (
          <div aria-busy="true" aria-label="Memuat jadwal" className="space-y-3">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : schedules.error ? (
          <ErrorState title="Jadwal tidak dapat dimuat" error={schedules.error} onRetry={() => void schedules.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={CalendarX2}
            title={`Belum ada jadwal ${monthLabel(month)}`}
            description="Pengurus belum menyusun jadwal untuk bulan ini. Coba lihat bulan lain."
          />
        ) : (
          <PublicScheduleList items={items} timeZone={DEFAULT_TIMEZONE} today={today} />
        )}
      </div>
    </div>
  )
}
