import { NumberingForm } from '@/components/pengaturan/NumberingForm'
import { SettingsShell } from '@/components/pengaturan/SettingsShell'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { useOrganizationSettings } from '@/hooks/useOrganizationSettings'

/** `/pengaturan/penomoran` (org:write). */
export function Component() {
  const query = useOrganizationSettings()
  const settings = query.data?.data
  return (
    <SettingsShell title="Penomoran Surat" description="Format nomor, urutan, dan rentang Ramadan.">
      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat penomoran" className="max-w-2xl space-y-3">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : query.error || !settings ? (
        <ErrorState title="Penomoran tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <NumberingForm key={settings.updated_at} settings={settings} />
      )}
    </SettingsShell>
  )
}
