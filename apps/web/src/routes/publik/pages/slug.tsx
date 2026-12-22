import { CalendarDays } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { PublicNotFound } from '@/components/publik/PublicNotFound'
import { SafeMarkdown } from '@/components/publik/SafeMarkdown'
import { useOrgSlug, usePublicPath } from '@/components/publik/usePublicRoute'
import { summarize, usePageMeta } from '@/components/publik/usePageMeta'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { usePublicPage } from '@/hooks/usePublicPage'
import { usePublicSite } from '@/hooks/usePublicSite'
import { ApiError } from '@/lib/api-mutator'
import { formatDate } from '@/lib/format'

/** `/p/:orgSlug/:slug`: halaman terbit dengan isi Markdown tersanitasi. Draf = 404. */
export function Component() {
  const { slug = '' } = useParams()
  const orgSlug = useOrgSlug()
  const path = usePublicPath(orgSlug)
  const query = usePublicPage(orgSlug, slug)
  const site = usePublicSite(orgSlug).data?.data
  const page = query.data?.data
  usePageMeta(
    page ? `${page.title}${site ? ` — ${site.org.name}` : ''}` : undefined,
    page ? summarize(page.content_md) : undefined,
  )

  if (query.isLoading) {
    return (
      <div aria-busy="true" aria-label="Memuat halaman" className="mx-auto max-w-3xl space-y-3 px-4 py-8">
        <Skeleton className="h-9 w-3/4" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    )
  }
  if (query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 422)) {
    return <PublicNotFound homePath={path()} />
  }
  if (query.error || !page) {
    return <ErrorState title="Halaman tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
  }
  return (
    <article className="mx-auto max-w-3xl px-4 py-8 md:py-12">
      <nav aria-label="Jejak halaman" className="mb-3 text-sm text-muted">
        <Link to={path()} className="inline-flex min-h-(--size-btn) items-center font-semibold text-primary">
          {site?.org.short_name ?? 'Beranda'}
        </Link>
        <span aria-hidden> / </span>
        <span aria-current="page">{page.title}</span>
      </nav>
      <h1 className="text-3xl font-bold tracking-tight break-words">{page.title}</h1>
      {page.published_at && (
        <p className="mt-2 flex items-center gap-2 text-sm text-muted">
          <CalendarDays aria-hidden className="size-4" />
          Diterbitkan {formatDate(page.published_at)}
        </p>
      )}
      <SafeMarkdown source={page.content_md} className="mt-6" />
    </article>
  )
}
