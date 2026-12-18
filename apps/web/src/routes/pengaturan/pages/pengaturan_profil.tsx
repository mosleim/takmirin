import { ProfileForm } from '@/components/pengaturan/ProfileForm'
import { SettingsShell } from '@/components/pengaturan/SettingsShell'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { useOrganizationProfile } from '@/hooks/useOrganizationProfile'

/** `/pengaturan/profil` (org:write). */
export function Component() {
  const query = useOrganizationProfile()
  const org = query.data?.data
  return (
    <SettingsShell title="Profil Organisasi" description="Identitas dan kontak yang tampil di situs publik.">
      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat profil" className="max-w-2xl space-y-3">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : query.error || !org ? (
        <ErrorState title="Profil tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <ProfileForm key={org.updated_at} org={org} />
      )}
    </SettingsShell>
  )
}
