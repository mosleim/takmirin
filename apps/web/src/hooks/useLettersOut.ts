import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import { getListDocumentsQueryKey } from '@/lib/api-generated/documents/documents'
import {
  getGetLetterOutQueryKey,
  getListLettersOutQueryKey,
  downloadLetterOutPdf,
  previewLetterOutPdf,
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

const SERVER_ERROR_MSG =
  'Server gagal memproses permintaan. Periksa status surat sebelum mencoba lagi.'
const errMsg = (e: unknown) => {
  if (e instanceof ApiError)
    return e.status >= 500 ? SERVER_ERROR_MSG : e.detail || 'Terjadi kesalahan'
  return 'Tidak dapat terhubung ke server. Periksa sambungan internet Anda.'
}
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

/** Batas tunggu render PDF (backend memakai Chromium, lambat). */
export const PDF_TIMEOUT_MS = 60_000

export type LetterOutPdfKind = 'preview' | 'final'

/**
 * Mengambil PDF surat keluar sebagai Blob: `preview` (draf bertanda air) atau `final` (bernomor / hasil TTD).
 * Satu permintaan sekali jalan (dobel klik diabaikan), batas waktu 60 dtk, galat ditampilkan sebagai toast.
 * Mengembalikan null bila gagal.
 */
export function useLetterOutPdf() {
  const [pending, setPending] = useState<LetterOutPdfKind | null>(null)
  const busy = useRef(false)
  const fetchPdf = useCallback(async (id: string, kind: LetterOutPdfKind): Promise<Blob | null> => {
    if (busy.current) return null
    busy.current = true
    setPending(kind)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), PDF_TIMEOUT_MS)
    try {
      return kind === 'preview'
        ? await previewLetterOutPdf(id, undefined, ctrl.signal)
        : await downloadLetterOutPdf(id, undefined, ctrl.signal)
    } catch (e) {
      toast.error(
        ctrl.signal.aborted
          ? 'Pembuatan PDF terlalu lama. Coba lagi sebentar lagi.'
          : e instanceof ApiError && e.status < 500
            ? e.detail || 'PDF tidak dapat dibuat'
            : `PDF gagal dibuat. ${e instanceof ApiError ? 'Server sedang bermasalah, coba lagi.' : 'Periksa sambungan internet Anda.'}`,
      )
      return null
    } finally {
      clearTimeout(timer)
      busy.current = false
      setPending(null)
    }
  }, [])
  return { fetchPdf, pending }
}
