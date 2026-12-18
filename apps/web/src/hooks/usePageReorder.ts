import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import { getListPagesQueryKey, updatePage } from '@/lib/api-generated/site/site'

export interface PageOrder {
  id: string
  sort_order: number
}

/** Simpan urutan halaman: hanya halaman yang `sort_order`-nya berubah dikirim; satu toast untuk seluruh perubahan. */
export function usePageReorder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (changes: PageOrder[]) => {
      for (const c of changes) await updatePage(c.id, { sort_order: c.sort_order })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: getListPagesQueryKey() })
      void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/api/v1/public/') })
      toast.success('Urutan halaman disimpan')
    },
    onError: (e) => toast.error(e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan'),
  })
}
