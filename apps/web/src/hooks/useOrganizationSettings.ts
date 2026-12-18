import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import { getGetMeQueryKey } from '@/lib/api-generated/auth/auth'
import {
  getGetOrganizationSettingsQueryKey,
  getListModulesQueryKey,
  useGetOrganizationSettings,
  useListModules,
  useSetModuleEnabled,
  useUpdateOrganizationSettings as useUpdateOrganizationSettingsOrval,
} from '@/lib/api-generated/organization/organization'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')

export function useOrganizationSettings() {
  return useGetOrganizationSettings({ query: { retry: false } })
}

/** Simpan pengaturan. getMe diinvalidasi bila enabled_modules pada hasil berbeda dari cache sebelumnya. */
export function useUpdateOrganizationSettings() {
  const qc = useQueryClient()
  return useUpdateOrganizationSettingsOrval({
    mutation: {
      onSuccess: (res) => {
        const before = qc.getQueryData<{ data: { enabled_modules: string[] } }>(
          getGetOrganizationSettingsQueryKey(),
        )?.data.enabled_modules
        qc.setQueryData(getGetOrganizationSettingsQueryKey(), res)
        if (!before || JSON.stringify([...before].sort()) !== JSON.stringify([...res.data.enabled_modules].sort())) {
          void qc.invalidateQueries({ queryKey: getGetMeQueryKey() })
          void qc.invalidateQueries({ queryKey: getListModulesQueryKey() })
        }
        toast.success('Pengaturan disimpan')
      },
      onError: (e) => toast.error(errMsg(e)),
    },
  })
}

export function useModuleList() {
  return useListModules(undefined, { query: { retry: false } })
}

/** Aktif/nonaktifkan modul; menginvalidasi getMe (enabled_modules) dan pengaturan. */
export function useToggleModule() {
  const qc = useQueryClient()
  return useSetModuleEnabled({
    mutation: {
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: getGetMeQueryKey() })
        void qc.invalidateQueries({ queryKey: getListModulesQueryKey() })
        void qc.invalidateQueries({ queryKey: getGetOrganizationSettingsQueryKey() })
        toast.success('Modul diperbarui')
      },
      onError: (e) => toast.error(errMsg(e)),
    },
  })
}
