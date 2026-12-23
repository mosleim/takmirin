import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  getGetMeQueryKey,
  useForgotPassword,
  useGetAuthConfig,
  useResetPassword,
} from '@/lib/api-generated/auth/auth'

/** Fitur masuk yang aktif di server. Belum terjawab atau gagal dianggap mati. */
export function useAuthConfig() {
  const query = useGetAuthConfig({ query: { retry: false, staleTime: 5 * 60 * 1000 } })
  return { passwordReset: query.data?.data.password_reset === true }
}

export function useForgot() {
  return useForgotPassword()
}

/** Atur ulang sandi. Server mencabut semua sesi, jadi profil di cache ikut dibuang. */
export function useReset() {
  const qc = useQueryClient()
  return useResetPassword({
    mutation: {
      onSuccess: () => {
        qc.removeQueries({ queryKey: getGetMeQueryKey() })
        toast.success('Sandi diperbarui')
      },
    },
  })
}
