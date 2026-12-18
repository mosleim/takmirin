import { ArrowDown, ArrowUp, ExternalLink, FileText, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { SettingsShell } from '@/components/pengaturan/SettingsShell'
import type { SitePage } from '@/components/pengaturan/types'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useMe } from '@/hooks/useMe'
import { usePageReorder } from '@/hooks/usePageReorder'
import { usePages } from '@/hooks/usePages'
import { cn } from '@/lib/cn'

/** `/pengaturan/situs` (pages:write): daftar halaman berurutan, naik/turun, tautan ke editor. */
export function Component() {
  const orgSlug = useMe().data?.data.org.slug
  const query = usePages({ limit: 100 })
  const reorder = usePageReorder()
  const pages = query.data?.data ?? []

  const move = (index: number, dir: -1 | 1) => {
    const next = [...pages]
    const j = index + dir
    if (j < 0 || j >= next.length) return
    ;[next[index], next[j]] = [next[j], next[index]]
    // Nomori ulang 0..n-1 agar urutan pasti walau sort_order awal sama; kirim hanya yang berubah.
    const changes = next.flatMap((p, i) => (p.sort_order === i ? [] : [{ id: p.id, sort_order: i }]))
    if (changes.length) reorder.mutate(changes)
  }

  return (
    <SettingsShell
      title="Situs Publik"
      description={query.data ? `${query.data.meta.total} halaman` : undefined}
      actions={
        orgSlug && (
          <a
            href={`/p/${orgSlug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-(--size-btn) items-center gap-2 rounded-md border border-border bg-surface px-4 text-base font-semibold hover:bg-primary-soft"
          >
            <ExternalLink aria-hidden className="size-5" />
            Lihat situs
          </a>
        )
      }
    >
      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat halaman" className="max-w-3xl space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : query.error ? (
        <ErrorState title="Daftar halaman tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
      ) : pages.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Belum ada halaman"
          description="Buat halaman pertama, misalnya Tentang Kami atau Kontak, lalu terbitkan agar tampil di situs publik."
        />
      ) : (
        <ol className="max-w-3xl space-y-3" aria-label="Urutan halaman situs">
          {pages.map((p: SitePage, i) => (
            <li key={p.id}>
              <Card padded={false} className="flex items-stretch">
                <Link
                  to={`/pengaturan/situs/${p.id}`}
                  className="min-w-0 flex-1 rounded-l-lg p-4 transition-colors hover:bg-primary-soft"
                >
                  <p className="text-base font-bold break-words">{p.title}</p>
                  <p className="mt-0.5 font-mono text-sm break-all text-muted">/{p.slug}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone={p.is_published ? 'success' : 'neutral'}>{p.is_published ? 'Terbit' : 'Draf'}</Badge>
                    {p.is_published && p.show_in_nav && <Badge tone="info">Di menu</Badge>}
                  </div>
                </Link>
                <div className="flex shrink-0 flex-col justify-center border-l border-border">
                  {([-1, 1] as const).map((dir) => {
                    const disabled = reorder.isPending || (dir === -1 ? i === 0 : i === pages.length - 1)
                    return (
                      <button
                        key={dir}
                        type="button"
                        disabled={disabled}
                        onClick={() => move(i, dir)}
                        aria-label={`${dir === -1 ? 'Naikkan' : 'Turunkan'} ${p.title}`}
                        className={cn(
                          'grid size-11 place-items-center text-muted transition-colors hover:bg-primary-soft hover:text-primary disabled:opacity-30',
                          dir === -1 ? 'rounded-tr-lg' : 'rounded-br-lg',
                        )}
                      >
                        {dir === -1 ? <ArrowUp aria-hidden className="size-5" /> : <ArrowDown aria-hidden className="size-5" />}
                      </button>
                    )
                  })}
                </div>
              </Card>
            </li>
          ))}
        </ol>
      )}

      <StickyActionBar>
        <Link
          to="/pengaturan/situs/baru"
          className="inline-flex min-h-(--size-btn-lg) items-center justify-center gap-2 rounded-md bg-primary px-4 text-base font-semibold text-on-primary shadow-sm hover:bg-primary-hover"
        >
          <Plus aria-hidden className="size-5" />
          Halaman baru
        </Link>
      </StickyActionBar>
    </SettingsShell>
  )
}
