import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  useAddKajianMaterial,
  useCreateKajian,
  useDeleteKajian,
  useGetKajian,
  useListKajian,
  useRemoveKajianMaterial,
  useSetKajianAttendance,
  useUpdateKajian,
  useUploadKajianPoster,
} from '@/lib/api-generated/kajian/kajian'
import type { ListKajianParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Daftar kajian (filter from/to/status/q). */
export function useKajianList(params?: ListKajianParams) {
  return useListKajian(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Detail kajian beserta materi. */
export function useKajian(id: string | undefined) {
  return useGetKajian(id ?? '', { query: { enabled: !!id, retry: false } })
}

/** Mutasi kajian: invalidasi daftar/detail + halaman publik, toast sukses/gagal (ApiError.detail). */
export function useKajianMutations() {
  const qc = useQueryClient()
  const refresh = () => {
    void qc.invalidateQueries({
      predicate: (q) => {
        const k = String(q.queryKey[0])
        return k.startsWith('/api/v1/masjid/kajian') || k.startsWith('/api/v1/public/')
      },
    })
  }
  const done = (msg: string) => () => {
    refresh()
    toast.success(msg)
  }
  return {
    create: useCreateKajian({ mutation: { onSuccess: done('Kajian dibuat'), onError } }),
    update: useUpdateKajian({ mutation: { onSuccess: done('Kajian disimpan'), onError } }),
    remove: useDeleteKajian({ mutation: { onSuccess: done('Kajian dihapus'), onError } }),
    setAttendance: useSetKajianAttendance({ mutation: { onSuccess: done('Kehadiran dicatat'), onError } }),
    uploadPoster: useUploadKajianPoster({ mutation: { onSuccess: done('Poster diunggah'), onError } }),
    addMaterial: useAddKajianMaterial({ mutation: { onSuccess: done('Materi ditambahkan'), onError } }),
    removeMaterial: useRemoveKajianMaterial({ mutation: { onSuccess: done('Materi dihapus'), onError } }),
  }
}
