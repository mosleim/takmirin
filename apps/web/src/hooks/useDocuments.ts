import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import {
  getGetDocumentQueryKey,
  getListDocumentsQueryKey,
  useCreateDocument as useCreateDocumentMutation,
  useDeleteDocument as useDeleteDocumentMutation,
  useGetDocument,
  useListDocuments,
  useSetDocumentSigners as useSetDocumentSignersMutation,
  useStartDocumentSigning as useStartDocumentSigningMutation,
} from '@/lib/api-generated/documents/documents'
import type { ListDocumentsParams } from '@/lib/api-generated/model'

export const errMsg = (e: unknown) =>
  e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan'
export const onError = (e: unknown) => toast.error(errMsg(e))

/** Invalidasi daftar dokumen + (opsional) detail dan daftar tanda tangannya. */
export function useRefreshDocuments() {
  const qc = useQueryClient()
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: getListDocumentsQueryKey() })
    if (id) {
      void qc.invalidateQueries({ queryKey: getGetDocumentQueryKey(id) })
      void qc.invalidateQueries({ queryKey: [`/api/v1/documents/${id}/signatures`] })
    }
  }
}

/** Daftar dokumen (scope, q, category, status, sort, page). Parameter kosong tidak dikirim. */
export function useDocumentsList(params?: ListDocumentsParams) {
  return useListDocuments(params, { query: { retry: false, placeholderData: keepPreviousData } })
}

/** Detail dokumen beserta penandatangan per langkah. */
export function useDocument(id: string | undefined) {
  return useGetDocument(id ?? '', { query: { enabled: !!id, retry: false } })
}

export function useCreateDocument() {
  const refresh = useRefreshDocuments()
  return useCreateDocumentMutation({
    mutation: {
      onSuccess: () => {
        refresh()
        toast.success('Dokumen diunggah')
      },
      onError,
    },
  })
}

export function useDeleteDocument() {
  const qc = useQueryClient()
  const refresh = useRefreshDocuments()
  return useDeleteDocumentMutation({
    mutation: {
      onSuccess: (_d, v) => {
        qc.removeQueries({ queryKey: getGetDocumentQueryKey(v.id) })
        refresh()
        toast.success('Dokumen dihapus')
      },
      onError,
    },
  })
}

export function useSetDocumentSigners() {
  const refresh = useRefreshDocuments()
  return useSetDocumentSignersMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Penandatangan disimpan')
      },
      onError,
    },
  })
}

export function useStartDocumentSigning() {
  const refresh = useRefreshDocuments()
  return useStartDocumentSigningMutation({
    mutation: {
      onSuccess: (_d, v) => {
        refresh(v.id)
        toast.success('Proses tanda tangan dimulai')
      },
      onError,
    },
  })
}
