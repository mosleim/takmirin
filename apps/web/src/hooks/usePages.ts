import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  getGetPageQueryKey,
  getListPagesQueryKey,
  useCreatePage,
  useDeletePage,
  useGetPage,
  useListPages,
  useUpdatePage,
} from '@/lib/api-generated/site/site'
import type { ListPagesParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')

/** Daftar halaman situs (admin, izin pages:write). */
export function usePages(params?: ListPagesParams) {
  return useListPages(params, { query: { retry: false } })
}

export function usePage(id: string | undefined) {
  return useGetPage(id ?? '', { query: { enabled: !!id, retry: false } })
}

/** Mutasi halaman: invalidasi daftar/detail + toast sukses/gagal. */
export function usePageMutations() {
  const qc = useQueryClient()
  const refresh = (id?: string) => {
    void qc.invalidateQueries({ queryKey: getListPagesQueryKey() })
    if (id) void qc.invalidateQueries({ queryKey: getGetPageQueryKey(id) })
    // situs publik memuat daftar halaman terbit & navigasi
    void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/api/v1/public/') })
  }
  const onError = (e: unknown) => toast.error(errMsg(e))
  const create = useCreatePage({
    mutation: {
      onSuccess: () => {
        refresh()
        toast.success('Halaman dibuat')
      },
      onError,
    },
  })
  const update = useUpdatePage({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Halaman disimpan')
      },
      onError,
    },
  })
  const remove = useDeletePage({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Halaman dihapus')
      },
      onError,
    },
  })
  return { create, update, remove }
}
