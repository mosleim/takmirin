import { KopForm } from '@/components/pengaturan/KopForm'
import { SettingsShell } from '@/components/pengaturan/SettingsShell'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { useOrganizationSettings } from '@/hooks/useOrganizationSettings'

/** `/pengaturan/kop` (org:write). */
export function Component() {
  const query = useOrganizationSettings()
  const settings = query.data?.data
  return (
    <SettingsShell title="Kop Surat" description="Kop yang dicetak di bagian atas surat keluar.">
      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat kop surat" className="max-w-2xl space-y-3">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      ) : query.error || !settings ? (
        <ErrorState title="Kop surat tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <KopForm key={settings.updated_at} settings={settings} />
      )}
    </SettingsShell>
  )
}
