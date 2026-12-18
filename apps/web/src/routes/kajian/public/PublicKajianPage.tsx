import { GraduationCap } from 'lucide-react'
import { useParams } from 'react-router'
import { PublicKajianCard } from '@/components/kajian/PublicKajianCard'
import { PublicNotFound } from '@/components/publik/PublicNotFound'
import { publicPath } from '@/components/publik/publicPaths'
import { usePageMeta } from '@/components/publik/usePageMeta'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { usePublicMasjid } from '@/hooks/usePublicMasjid'
import { usePublicSite } from '@/hooks/usePublicSite'
import { ApiError } from '@/lib/api-mutator'
import { DEFAULT_TIMEZONE } from '@/lib/format'

/** `/p/:orgSlug/kajian`: kajian mendatang dan yang baru selesai (kartu + poster), tanpa login. */
export function Component() {
  const { orgSlug = '' } = useParams()
  const { kajian } = usePublicMasjid(orgSlug)
  const site = usePublicSite(orgSlug).data?.data
  const items = kajian.data?.data ?? []
  const upcoming = items.filter((k) => k.status === 'scheduled')
  const past = items.filter((k) => k.status !== 'scheduled')
  usePageMeta(
    `Kajian${site ? ` — ${site.org.name}` : ''}`,
    `Jadwal kajian dan materi terbaru${site ? ` di ${site.org.name}` : ''}`,
  )

  if (kajian.error instanceof ApiError && (kajian.error.status === 404 || kajian.error.status === 422)) {
    return <PublicNotFound homePath={publicPath(orgSlug)} what="Kajian" />
  }

  const grid = (list: typeof items) => (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((k) => (
        <li key={k.id}>
          <PublicKajianCard kajian={k} timeZone={DEFAULT_TIMEZONE} />
        </li>
      ))}
    </ul>
  )

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:py-12">
      <h1 className="text-3xl font-bold tracking-tight">Kajian</h1>
      <p className="mt-1 text-base text-muted">Majelis ilmu yang terbuka untuk jamaah.</p>

      <div className="mt-6 space-y-10">
        {kajian.isLoading ? (
          <div aria-busy="true" aria-label="Memuat kajian" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-72 w-full rounded-lg" />
            ))}
          </div>
        ) : kajian.error ? (
          <ErrorState title="Kajian tidak dapat dimuat" error={kajian.error} onRetry={() => void kajian.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon={GraduationCap} title="Belum ada kajian" description="Jadwal kajian belum diumumkan. Silakan kembali lagi nanti." />
        ) : (
          <>
            <section aria-labelledby="akan-h">
              <h2 id="akan-h" className="mb-3 text-xl font-bold">
                Akan datang
              </h2>
              {upcoming.length > 0 ? grid(upcoming) : <p className="text-sm text-muted">Belum ada kajian yang dijadwalkan.</p>}
            </section>
            {past.length > 0 && (
              <section aria-labelledby="lalu-h">
                <h2 id="lalu-h" className="mb-3 text-xl font-bold">
                  Kajian sebelumnya
                </h2>
                {grid(past)}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}
