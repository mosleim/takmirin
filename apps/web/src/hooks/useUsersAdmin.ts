import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  getGetUserQueryKey,
  getListUsersQueryKey,
  useCreateUser,
  useDeleteUser,
  useGetUser,
  useListUsers,
  useResetUserPassword,
  useUpdateUser,
} from '@/lib/api-generated/users/users'
import type { ListUsersParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')

/** Daftar pengguna (admin, izin users:read). */
export function useUsersAdmin(params?: ListUsersParams) {
  return useListUsers(params, { query: { retry: false } })
}

export function useUserAdmin(id: string | undefined) {
  return useGetUser(id ?? '', { query: { enabled: !!id, retry: false } })
}

/** Mutasi pengguna: invalidasi daftar/detail + toast sukses/gagal. */
export function useUserMutations() {
  const qc = useQueryClient()
  const refresh = (id?: string) => {
    void qc.invalidateQueries({ queryKey: getListUsersQueryKey() })
    if (id) void qc.invalidateQueries({ queryKey: getGetUserQueryKey(id) })
  }
  const onError = (e: unknown) => toast.error(errMsg(e))
  const create = useCreateUser({
    mutation: {
      onSuccess: () => {
        refresh()
        toast.success('Pengguna dibuat')
      },
      onError,
    },
  })
  const update = useUpdateUser({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Pengguna disimpan')
      },
      onError,
    },
  })
  const remove = useDeleteUser({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Pengguna dihapus')
      },
      onError,
    },
  })
  // Sandi sementara ditampilkan UI dari hasil mutasi; tanpa toast sukses agar tidak bocor ke notifikasi.
  const resetPassword = useResetUserPassword({ mutation: { onError } })
  return { create, update, remove, resetPassword }
}
