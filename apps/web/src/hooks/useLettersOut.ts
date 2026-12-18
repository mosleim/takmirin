import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import { getListDocumentsQueryKey } from '@/lib/api-generated/documents/documents'
import {
  getGetLetterOutQueryKey,
  getListLettersOutQueryKey,
  useApproveLetterOut as useApproveLetterOutMutation,
  useCreateLetterOut as useCreateLetterOutMutation,
  useDeleteLetterOut as useDeleteLetterOutMutation,
  useGetLetterOut,
  useListLettersOut,
  useRejectLetterOut as useRejectLetterOutMutation,
  useSubmitLetterOut as useSubmitLetterOutMutation,
  useUpdateLetterOut as useUpdateLetterOutMutation,
  useVoidLetterOut as useVoidLetterOutMutation,
} from '@/lib/api-generated/lettersout/lettersout'
import type { ListLettersOutParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Daftar surat keluar (izin letters_out:read). Parameter kosong tidak dikirim (ditangani mutator). */
export function useLettersOutList(params?: ListLettersOutParams) {
  return useListLettersOut(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Detail surat keluar. */
export function useLetterOut(id: string | undefined) {
  return useGetLetterOut(id ?? '', { query: { enabled: !!id, retry: false } })
}

/** Invalidasi daftar + (opsional) detail surat; dipakai semua mutasi surat keluar. */
function useRefreshLettersOut() {
  const qc = useQueryClient()
  return (id?: string, withDocuments = false) => {
    void qc.invalidateQueries({ queryKey: getListLettersOutQueryKey() })
    if (id) void qc.invalidateQueries({ queryKey: getGetLetterOutQueryKey(id) })
    // approve/void membuat atau membatalkan dokumen tanda tangan terkait
    if (withDocuments) void qc.invalidateQueries({ queryKey: getListDocumentsQueryKey() })
  }
}

export function useCreateLetterOut() {
  const refresh = useRefreshLettersOut()
  return useCreateLetterOutMutation({
    mutation: {
      onSuccess: () => {
        refresh()
        toast.success('Draf surat keluar dibuat')
      },
      onError,
    },
  })
}

export function useUpdateLetterOut() {
  const refresh = useRefreshLettersOut()
  return useUpdateLetterOutMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Surat keluar disimpan')
      },
      onError,
    },
  })
}

export function useDeleteLetterOut() {
  const qc = useQueryClient()
  const refresh = useRefreshLettersOut()
  return useDeleteLetterOutMutation({
    mutation: {
      onSuccess: (_d, v) => {
        qc.removeQueries({ queryKey: getGetLetterOutQueryKey(v.id) })
        refresh()
        toast.success('Draf surat keluar dihapus')
      },
      onError,
    },
  })
}

export function useSubmitLetterOut() {
  const refresh = useRefreshLettersOut()
  return useSubmitLetterOutMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Surat diajukan untuk ditelaah')
      },
      onError,
    },
  })
}

export function useApproveLetterOut() {
  const refresh = useRefreshLettersOut()
  return useApproveLetterOutMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id, true)
        toast.success('Surat disetujui dan diberi nomor')
      },
      onError,
    },
  })
}

export function useRejectLetterOut() {
  const refresh = useRefreshLettersOut()
  return useRejectLetterOutMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Surat dikembalikan ke draf')
      },
      onError,
    },
  })
}

export function useVoidLetterOut() {
  const refresh = useRefreshLettersOut()
  return useVoidLetterOutMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id, true)
        toast.success('Surat dibatalkan')
      },
      onError,
    },
  })
}
