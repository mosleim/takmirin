import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import { useUploadFile } from '@/lib/api-generated/files/files'

/** Unggah foto/PDF nota kas (`purpose: cash_attachment`); mengembalikan metadata berkas (`data.id`). */
export function useUploadCashAttachment() {
  return useUploadFile({
    mutation: {
      onError: (e) => toast.error(e instanceof ApiError && e.detail ? e.detail : 'Nota gagal diunggah'),
    },
  })
}
