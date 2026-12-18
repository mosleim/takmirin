import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { previewLetterNumbering } from '@/lib/api-generated/organization/organization'
import type { NumberingPreviewRequest } from '@/lib/api-generated/model'

export const NUMBERING_PREVIEW_DEBOUNCE_MS = 400

/** Pratinjau penomoran surat langsung: debounce 400 ms, lalu previewLetterNumbering (tidak mengalokasikan nomor). */
export function useNumberingPreview(req: NumberingPreviewRequest) {
  const [debounced, setDebounced] = useState(req)
  const key = JSON.stringify(req)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(JSON.parse(key) as NumberingPreviewRequest), NUMBERING_PREVIEW_DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [key])
  return useQuery({
    queryKey: ['/api/v1/organization/settings/numbering-preview', debounced],
    queryFn: ({ signal }) => previewLetterNumbering(debounced, undefined, signal),
    enabled: debounced.letter_number_format.length > 0,
    retry: false,
    placeholderData: (prev) => prev,
  })
}
