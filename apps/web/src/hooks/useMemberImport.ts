import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  useCommitMemberImport,
  useDownloadMemberImportTemplate,
  usePreviewMemberImport,
} from '@/lib/api-generated/members/members'
import type { ApiError } from '@/lib/api-mutator'

const errorMessage = (e: unknown) => (e as ApiError).detail || 'Terjadi kesalahan'

/** Pratinjau impor CSV: kirim `{ data: { file } }`; hasil berisi `import_token`. */
export function useMemberImportPreview() {
  return usePreviewMemberImport({ mutation: { onError: (e) => toast.error(errorMessage(e)) } })
}

/** Menjalankan impor dari token pratinjau; daftar anggota di-refresh. */
export function useMemberImportCommit() {
  const qc = useQueryClient()
  return useCommitMemberImport({
    mutation: {
      onSuccess: async (res) => {
        await qc.invalidateQueries({ queryKey: ['/api/v1/members'] })
        toast.success(`${res.data.created} anggota diimpor, ${res.data.skipped} dilewati`)
      },
      onError: (e) => toast.error(errorMessage(e)),
    },
  })
}

/** Templat CSV (Blob) — diambil saat `refetch()` dipanggil. */
export function useMemberImportTemplate() {
  return useDownloadMemberImportTemplate({ query: { enabled: false } })
}
