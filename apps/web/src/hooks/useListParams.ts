import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'

export interface ListParamsBase {
  page: number
  limit: number
  q: string
  sort: string
}

type Scalar = string | number | boolean

/**
 * Parameter list di URL (`page, limit, q, sort` + filter lain). Nilai sama dengan default tidak ditulis ke URL.
 * Mengubah apa pun selain `page` mengembalikan `page` ke 1.
 */
export function useListParams<T extends Record<string, Scalar>>(
  defaults: T & Partial<ListParamsBase>,
) {
  const [searchParams, setSearchParams] = useSearchParams()
  const merged = useMemo(
    () => ({ page: 1, limit: 20, q: '', sort: '', ...defaults }) as T & ListParamsBase,
    // defaults biasanya literal baru tiap render; kuncinya cukup isinya
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(defaults)],
  )

  const params = useMemo(() => {
    const out: Record<string, Scalar> = {}
    for (const [key, def] of Object.entries(merged)) {
      const raw = searchParams.get(key)
      if (raw === null) out[key] = def
      else if (typeof def === 'number')
        out[key] = Number.isFinite(Number(raw)) && raw !== '' ? Number(raw) : def
      else if (typeof def === 'boolean') out[key] = raw === 'true'
      else out[key] = raw
    }
    return out as T & ListParamsBase
  }, [searchParams, merged])

  const setParams = useCallback(
    (patch: Partial<T & ListParamsBase>) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          const resetPage = Object.keys(patch).some((k) => k !== 'page')
          const apply = (key: string, value: Scalar | undefined) => {
            if (value === undefined || value === '' || String(value) === String(merged[key]))
              next.delete(key)
            else next.set(key, String(value))
          }
          for (const [k, v] of Object.entries(patch)) apply(k, v as Scalar | undefined)
          if (resetPage && !('page' in patch)) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams, merged],
  )

  return [params, setParams] as const
}
