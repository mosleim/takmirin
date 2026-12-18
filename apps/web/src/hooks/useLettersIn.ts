import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  getGetLetterInQueryKey,
  getListDispositionsQueryKey,
  getListLettersInQueryKey,
  useAddLetterInAttachment as useAddLetterInAttachment_,
  useCreateLetterIn as useCreateLetterInMutation,
  useDeleteLetterIn as useDeleteLetterInMutation,
  useGetLetterIn,
  useListLettersIn,
  useRemoveLetterInAttachment as useRemoveLetterInAttachment_,
  useSetLetterInStatus as useSetLetterInStatus_,
  useUpdateLetterIn as useUpdateLetterInMutation,
} from '@/lib/api-generated/lettersin/lettersin'
import type { ListLettersInParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Daftar surat masuk (izin letters_in:read). Parameter kosong tidak dikirim (ditangani mutator). */
export function useLettersInList(params?: ListLettersInParams) {
  return useListLettersIn(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Detail surat masuk beserta lampiran. */
export function useLetterIn(id: string | undefined) {
  return useGetLetterIn(id ?? '', { query: { enabled: !!id, retry: false } })
}

/** Invalidasi daftar + (opsional) detail surat; dipakai semua mutasi surat. */
function useRefreshLetters() {
  const qc = useQueryClient()
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: getListLettersInQueryKey() })
    if (id) void qc.invalidateQueries({ queryKey: getGetLetterInQueryKey(id) })
  }
}

export function useCreateLetterIn() {
  const refresh = useRefreshLetters()
  return useCreateLetterInMutation({
    mutation: {
      onSuccess: () => {
        refresh()
        toast.success('Surat masuk dicatat')
      },
      onError,
    },
  })
}

export function useUpdateLetterIn() {
  const refresh = useRefreshLetters()
  return useUpdateLetterInMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Surat masuk disimpan')
      },
      onError,
    },
  })
}

export function useDeleteLetterIn() {
  const qc = useQueryClient()
  const refresh = useRefreshLetters()
  return useDeleteLetterInMutation({
    mutation: {
      onSuccess: (_d, v) => {
        qc.removeQueries({ queryKey: getGetLetterInQueryKey(v.id) })
        qc.removeQueries({ queryKey: getListDispositionsQueryKey(v.id) })
        refresh()
        toast.success('Surat masuk dihapus')
      },
      onError,
    },
  })
}

export function useAddLetterInAttachment() {
  const refresh = useRefreshLetters()
  return useAddLetterInAttachment_({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Lampiran ditambahkan')
      },
      onError,
    },
  })
}

export function useRemoveLetterInAttachment() {
  const refresh = useRefreshLetters()
  return useRemoveLetterInAttachment_({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Lampiran dihapus')
      },
      onError,
    },
  })
}

export function useSetLetterInStatus() {
  const refresh = useRefreshLetters()
  return useSetLetterInStatus_({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Status surat diubah')
      },
      onError,
    },
  })
}
