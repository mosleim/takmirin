import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  getGetLetterTemplateQueryKey,
  getListLetterTemplatesQueryKey,
  useCreateLetterTemplate as useCreateLetterTemplateMutation,
  useDeleteLetterTemplate as useDeleteLetterTemplateMutation,
  useGetLetterTemplate,
  useListLetterTemplates,
  useUpdateLetterTemplate as useUpdateLetterTemplateMutation,
} from '@/lib/api-generated/lettersout/lettersout'
import type { ListLetterTemplatesParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')
const onError = (e: unknown) => toast.error(errMsg(e))

/** Daftar templat surat (izin letters_out:read). */
export function useLetterTemplates(params?: ListLetterTemplatesParams) {
  return useListLetterTemplates(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Detail templat surat. */
export function useLetterTemplate(id: string | undefined) {
  return useGetLetterTemplate(id ?? '', { query: { enabled: !!id, retry: false } })
}

function useRefreshTemplates() {
  const qc = useQueryClient()
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: getListLetterTemplatesQueryKey() })
    if (id) void qc.invalidateQueries({ queryKey: getGetLetterTemplateQueryKey(id) })
  }
}

export function useCreateLetterTemplate() {
  const refresh = useRefreshTemplates()
  return useCreateLetterTemplateMutation({
    mutation: {
      onSuccess: () => {
        refresh()
        toast.success('Templat surat dibuat')
      },
      onError,
    },
  })
}

export function useUpdateLetterTemplate() {
  const refresh = useRefreshTemplates()
  return useUpdateLetterTemplateMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Templat surat disimpan')
      },
      onError,
    },
  })
}

export function useDeleteLetterTemplate() {
  const qc = useQueryClient()
  const refresh = useRefreshTemplates()
  return useDeleteLetterTemplateMutation({
    mutation: {
      onSuccess: (_d, v) => {
        qc.removeQueries({ queryKey: getGetLetterTemplateQueryKey(v.id) })
        refresh()
        toast.success('Templat surat dihapus')
      },
      onError,
    },
  })
}
