import { Network } from 'lucide-react'
import { PublicOrgTree } from '@/components/publik/PublicOrgTree'
import { useOrgSlug } from '@/components/publik/usePublicRoute'
import { usePageMeta } from '@/components/publik/usePageMeta'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { usePublicOrgChart } from '@/hooks/usePublicOrgChart'
import { usePublicSite } from '@/hooks/usePublicSite'
import { ApiError } from '@/lib/api-mutator'

/** `/p/:orgSlug/struktur`: bagan pengurus periode aktif. */
export function Component() {
  const orgSlug = useOrgSlug()
  const query = usePublicOrgChart(orgSlug)
  const site = usePublicSite(orgSlug).data?.data
  const chart = query.data?.data
  usePageMeta(
    `Struktur pengurus${site ? ` — ${site.org.name}` : ''}`,
    chart ? `Susunan pengurus periode ${chart.period_name}` : undefined,
  )

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:py-12 lg:max-w-6xl">
      <h1 className="text-3xl font-bold tracking-tight">Struktur pengurus</h1>
      {chart && <p className="mt-1 text-base text-muted">Periode {chart.period_name}</p>}
      <div className="mt-6">
        {query.isLoading ? (
          <div aria-busy="true" aria-label="Memuat struktur" className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="ml-5 h-20 w-[calc(100%-1.25rem)]" />
            <Skeleton className="ml-5 h-20 w-[calc(100%-1.25rem)]" />
          </div>
        ) : query.error && !(query.error instanceof ApiError && query.error.status === 404) ? (
          <ErrorState title="Struktur tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
        ) : !chart || chart.positions.length === 0 ? (
          <EmptyState
            icon={Network}
            title="Struktur belum tersedia"
            description="Pengurus periode berjalan belum dipublikasikan."
          />
        ) : (
          <PublicOrgTree positions={chart.positions} />
        )}
      </div>
    </div>
  )
}
