import { useParams } from 'react-router'
import { PageEditor } from '@/components/pengaturan/PageEditor'
import { SettingsShell } from '@/components/pengaturan/SettingsShell'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { useMe } from '@/hooks/useMe'
import { usePage } from '@/hooks/usePages'

/** `/pengaturan/situs/baru` dan `/pengaturan/situs/:id` (pages:write). */
export function Component() {
  const { id } = useParams()
  const orgSlug = useMe().data?.data.org.slug
  const query = usePage(id)
  const page = query.data?.data
  return (
    <SettingsShell title={id ? 'Ubah halaman' : 'Halaman baru'} back={{ to: '/pengaturan/situs', label: 'Situs publik' }}>
      {id && query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat halaman" className="max-w-3xl space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : id && (query.error || !page) ? (
        <ErrorState title="Halaman tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <PageEditor key={page?.id ?? 'baru'} page={page} orgSlug={orgSlug} />
      )}
    </SettingsShell>
  )
}
