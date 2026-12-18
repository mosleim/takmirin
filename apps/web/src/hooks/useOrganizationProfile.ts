import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import { getGetMeQueryKey } from '@/lib/api-generated/auth/auth'
import {
  getGetOrganizationQueryKey,
  getGetOrganizationSettingsQueryKey,
  useGetOrganization,
  useUpdateOrganization,
  useUploadOrganizationLogo,
} from '@/lib/api-generated/organization/organization'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')

/** Profil organisasi (izin org:read). */
export function useOrganizationProfile() {
  return useGetOrganization({ query: { retry: false } })
}

/** Simpan profil; nama/singkatan tampil di sesi (getMe) sehingga ikut diinvalidasi. */
export function useUpdateOrganizationProfile() {
  const qc = useQueryClient()
  return useUpdateOrganization({
    mutation: {
      onSuccess: (res) => {
        qc.setQueryData(getGetOrganizationQueryKey(), res)
        void qc.invalidateQueries({ queryKey: getGetMeQueryKey() })
        toast.success('Profil organisasi disimpan')
      },
      onError: (e) => toast.error(errMsg(e)),
    },
  })
}

/** Unggah logo (kamera/berkas); logo dipakai di sesi, pengaturan (kop), dan profil. */
export function useUploadLogo() {
  const qc = useQueryClient()
  return useUploadOrganizationLogo({
    mutation: {
      onSuccess: (res) => {
        qc.setQueryData(getGetOrganizationQueryKey(), res)
        void qc.invalidateQueries({ queryKey: getGetMeQueryKey() })
        void qc.invalidateQueries({ queryKey: getGetOrganizationSettingsQueryKey() })
        toast.success('Logo diperbarui')
      },
      onError: (e) => toast.error(errMsg(e)),
    },
  })
}
