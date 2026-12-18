import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  getGetLetterInQueryKey,
  getListDispositionsQueryKey,
  getListLettersInQueryKey,
  getListMyDispositionsQueryKey,
  useCreateDisposition as useCreateDispositionMutation,
  useListDispositions,
  useListMyDispositions,
  useUpdateDispositionStatus as useUpdateDispositionStatusMutation,
} from '@/lib/api-generated/lettersin/lettersin'
import type { ListDispositionsParams, ListMyDispositionsParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Disposisi suatu surat (izin letters_in:read). */
export function useDispositions(letterId: string | undefined, params?: ListDispositionsParams) {
  return useListDispositions(letterId ?? '', params, {
    query: { enabled: !!letterId, retry: false, placeholderData: keepPreviousData },
  })
}

/** Disposisi yang ditujukan ke pengguna saat ini. */
export function useMyDispositions(params?: ListMyDispositionsParams) {
  return useListMyDispositions(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Disposisi mengubah status surat dan daftar saya: invalidasi semuanya yang terkait surat itu. */
function useRefreshDispositions() {
  const qc = useQueryClient()
  return (letterId: string) => {
    void qc.invalidateQueries({ queryKey: getListDispositionsQueryKey(letterId) })
    void qc.invalidateQueries({ queryKey: getGetLetterInQueryKey(letterId) })
    void qc.invalidateQueries({ queryKey: getListLettersInQueryKey() })
    void qc.invalidateQueries({ queryKey: getListMyDispositionsQueryKey() })
  }
}

export function useCreateDisposition() {
  const refresh = useRefreshDispositions()
  return useCreateDispositionMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Disposisi dikirim')
      },
      onError,
    },
  })
}

export function useUpdateDispositionStatus() {
  const refresh = useRefreshDispositions()
  return useUpdateDispositionStatusMutation({
    mutation: {
      onSuccess: (res) => {
        refresh(res.data.letter_in_id)
        toast.success('Status disposisi diubah')
      },
      onError,
    },
  })
}
