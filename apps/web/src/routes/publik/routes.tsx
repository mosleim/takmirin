import { DEFAULT_PUBLIC_ROUTE_ID } from '@/components/publik/usePublicRoute'
import { requireDefaultSite } from '@/lib/guards'
import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = []

/**
 * Halaman publik dengan `PublicLayout`, tanpa login: `/p/:orgSlug/*`, dan alamat pendek organisasi bawaan.
 * Rute statis (`struktur`, dan rute 11/12 lewat `extra`) diprioritaskan React Router di atas `:slug`.
 * `/jadwal` pendek tidak di sini: alamatnya milik pengurus, versi publiknya lewat cangkang privat (RootShell).
 */
export function buildPublicRoutes(extra: RouteObject[]): RouteObject[] {
  const page = { path: ':slug', lazy: () => import('./pages/slug') }
  const struktur = { path: 'struktur', lazy: () => import('./pages/struktur') }
  return [
    {
      path: '/p/:orgSlug',
      lazy: () => import('@/components/publik/PublicLayout'),
      children: [{ index: true, lazy: () => import('./pages/index') }, struktur, ...extra, page],
    },
    {
      id: DEFAULT_PUBLIC_ROUTE_ID,
      loader: requireDefaultSite,
      lazy: () => import('@/components/publik/PublicLayout'),
      children: [
        struktur,
        ...extra.filter((r) => r.path !== 'jadwal'),
        { ...page, path: 'halaman/:slug' },
      ],
    },
  ]
}
