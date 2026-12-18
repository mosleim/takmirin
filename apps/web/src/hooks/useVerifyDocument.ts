import { useVerifyDocument as useVerifyDocumentQuery } from '@/lib/api-generated/documents/documents'

/** Verifikasi publik berdasarkan kode (tanpa login). 404 = kode tak dikenal (error query). */
export function useVerifyDocument(code: string | undefined) {
  return useVerifyDocumentQuery(code ?? '', { query: { enabled: !!code, retry: false } })
}
