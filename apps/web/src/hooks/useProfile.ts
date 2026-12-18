import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { getGetMeQueryKey, useChangePassword } from '@/lib/api-generated/auth/auth'
import type { MeResponse } from '@/lib/api-generated/model/meResponse'
import { useUpdateMyProfile } from '@/lib/api-generated/users/users'

/** Ubah nama sendiri; cache sesi (`getMe`) diperbarui langsung. */
export function useUpdateProfile() {
  const qc = useQueryClient()
  return useUpdateMyProfile({
    mutation: {
      onSuccess: (res) => {
        qc.setQueryData<MeResponse>(getGetMeQueryKey(), (old) =>
          old ? { data: { ...old.data, user: res.data } } : old,
        )
        toast.success('Profil diperbarui')
      },
    },
  })
}

/** Ganti kata sandi sendiri. */
export function useChangeMyPassword() {
  return useChangePassword({
    mutation: { onSuccess: () => toast.success('Kata sandi diganti') },
  })
}
