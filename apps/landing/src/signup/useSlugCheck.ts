import { useEffect, useState } from 'react'
import { checkSlug, type SlugStatus } from '../api'

const DELAY_MS = 400

/** Pesan bila bentuk alamat belum sah; sama dengan server. Daftar terlarang tetap diperiksa server. */
export function slugError(slug: string): string | null {
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return 'Alamat harus 3-40 karakter: huruf kecil, angka, atau tanda hubung'
  if (slug.startsWith('-') || slug.endsWith('-')) return 'Alamat tidak boleh diawali atau diakhiri tanda hubung'
  if (slug.startsWith('xn--')) return 'Alamat ini tidak bisa dipakai'
  return null
}

/**
 * Cek ketersediaan alamat, ditunda 400 ms. Hanya saran: gagal cek diam saja, dan alamat yang sedang
 * ditahan pendaftaran sendiri juga terbaca terpakai.
 * null = tidak ada yang perlu ditampilkan.
 */
export function useSlugCheck(slug: string): SlugStatus | 'checking' | null {
  const [result, setResult] = useState<{ slug: string; status: SlugStatus | null }>()
  const valid = slugError(slug) === null

  useEffect(() => {
    if (!valid) return
    // Dibatalkan saat alamat berubah, sehingga jawaban yang terlambat tidak pernah dipakai.
    const controller = new AbortController()
    const timer = setTimeout(() => {
      checkSlug(slug, controller.signal).then(
        (status) => setResult({ slug, status }),
        () => {
          if (!controller.signal.aborted) setResult({ slug, status: null })
        },
      )
    }, DELAY_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [slug, valid])

  if (!valid) return null
  return result?.slug === slug ? result.status : 'checking'
}
