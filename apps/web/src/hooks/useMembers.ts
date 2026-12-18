import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  useCreateMember as useCreateMemberMutation,
  useDeleteMember as useDeleteMemberMutation,
  useGetMember,
  useListMembers,
  useUpdateMember as useUpdateMemberMutation,
  useUploadMemberPhoto as useUploadMemberPhotoMutation,
} from '@/lib/api-generated/members/members'
import type { ListMembersParams } from '@/lib/api-generated/model'
import type { ApiError } from '@/lib/api-mutator'

const errorMessage = (e: unknown) => (e as ApiError).detail || 'Terjadi kesalahan'

function useInvalidateMembers() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ['/api/v1/members', '/api/v1/org-chart', '/api/v1/positions'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
}

/** Daftar anggota (`q`, `status`, `gender`, `sort`, `page`, `limit`). */
export function useMembersList(params?: ListMembersParams) {
  return useListMembers(params)
}

export function useMember(id: string | undefined) {
  return useGetMember(id ?? '', { query: { enabled: !!id } })
}

export function useCreateMember() {
  const invalidate = useInvalidateMembers()
  return useCreateMemberMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Anggota ditambahkan')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

export function useUpdateMember() {
  const invalidate = useInvalidateMembers()
  return useUpdateMemberMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Anggota disimpan')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

export function useDeleteMember() {
  const invalidate = useInvalidateMembers()
  return useDeleteMemberMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Anggota dihapus')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

/** Mengganti foto anggota (multipart `file`; server memperkecil ke 512 px). */
export function useUploadMemberPhoto() {
  const invalidate = useInvalidateMembers()
  return useUploadMemberPhotoMutation({
    mutation: {
      onSuccess: async () => {
        await invalidate()
        toast.success('Foto diperbarui')
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}
