import { Blocks } from 'lucide-react'
import { ModuleList } from '@/components/pengaturan/ModuleList'
import { SettingsShell } from '@/components/pengaturan/SettingsShell'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { useModuleList, useOrganizationSettings } from '@/hooks/useOrganizationSettings'

/** `/pengaturan/modul` (org:write): saklar modul; mengubah menu navigasi seketika. */
export function Component() {
  const modules = useModuleList()
  const settings = useOrganizationSettings()
  const list = modules.data?.data ?? []
  const error = modules.error ?? settings.error
  return (
    <SettingsShell title="Modul" description="Fitur tambahan yang dapat diaktifkan sesuai kebutuhan organisasi.">
      {modules.isLoading || settings.isLoading ? (
        <div aria-busy="true" aria-label="Memuat modul" className="max-w-2xl space-y-3">
          <Skeleton className="h-40 w-full" />
        </div>
      ) : error || !settings.data ? (
        <ErrorState
          title="Modul tidak dapat dimuat"
          error={error}
          onRetry={() => {
            void modules.refetch()
            void settings.refetch()
          }}
        />
      ) : list.length === 0 ? (
        <EmptyState icon={Blocks} title="Belum ada modul" description="Tidak ada modul tambahan yang tersedia." />
      ) : (
        <ModuleList modules={list} settings={settings.data.data} />
      )}
    </SettingsShell>
  )
}
