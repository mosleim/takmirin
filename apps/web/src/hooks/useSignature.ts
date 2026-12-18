import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { onError, useRefreshDocuments } from '@/hooks/useDocuments'
import {
  getGetMySignatureQueryKey,
  useDeclineDocument as useDeclineDocumentMutation,
  useGetMySignature,
  useListSignerCandidates,
  useSignDocument as useSignDocumentMutation,
  useUploadMySignature as useUploadMySignatureMutation,
} from '@/lib/api-generated/documents/documents'
import type { ListSignerCandidatesParams } from '@/lib/api-generated/model'

/** Calon penandatangan (izin documents:write). */
export function useSignerCandidates(params?: ListSignerCandidatesParams) {
  return useListSignerCandidates(params, { query: { retry: false } })
}

/** Info tanda tangan milik sendiri (izin documents:sign). */
export function useMySignature(enabled = true) {
  return useGetMySignature({ query: { enabled, retry: false } })
}

export function useUploadMySignature() {
  const qc = useQueryClient()
  return useUploadMySignatureMutation({
    mutation: {
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: getGetMySignatureQueryKey() })
        toast.success('Tanda tangan disimpan')
      },
      onError,
    },
  })
}

export function useSignDocument() {
  const refresh = useRefreshDocuments()
  return useSignDocumentMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Dokumen ditandatangani')
      },
      onError,
    },
  })
}

export function useDeclineDocument() {
  const refresh = useRefreshDocuments()
  return useDeclineDocumentMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Dokumen ditolak')
      },
      onError,
    },
  })
}
