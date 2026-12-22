import { useParams, useRouteLoaderData } from 'react-router'
import { useDefaultPublicSlug } from '@/hooks/usePublicSite'
import { publicPath } from './publicPaths'

/** Id rute induk alamat pendek; loader-nya mengembalikan `{ orgSlug }` organisasi bawaan. */
export const DEFAULT_PUBLIC_ROUTE_ID = 'public-default'

/** Slug organisasi halaman publik: parameter `/p/:orgSlug`, atau organisasi bawaan di alamat pendek. */
export function useOrgSlug(): string {
  const { orgSlug } = useParams()
  const data = useRouteLoaderData(DEFAULT_PUBLIC_ROUTE_ID) as { orgSlug: string } | undefined
  return orgSlug ?? data?.orgSlug ?? ''
}

/** `publicPath` untuk satu organisasi; alamat pendek dipakai bila ia organisasi bawaan. */
export function usePublicPath(orgSlug: string): (slug?: string) => string {
  const isDefault = useDefaultPublicSlug() === orgSlug
  return (slug = '') => publicPath(orgSlug, slug, isDefault)
}
