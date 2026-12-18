import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = []

/**
 * Halaman publik di bawah /p/:orgSlug (tanpa login) dengan `PublicLayout`. Rute statis (`struktur`, dan rute
 * 11/12 lewat `extra`) diprioritaskan React Router di atas `:slug`.
 */
export function buildPublicRoutes(extra: RouteObject[]): RouteObject[] {
  return [
    {
      path: '/p/:orgSlug',
      lazy: () => import('@/components/publik/PublicLayout'),
      children: [
        { index: true, lazy: () => import('./pages/index') },
        { path: 'struktur', lazy: () => import('./pages/struktur') },
        ...extra,
        { path: ':slug', lazy: () => import('./pages/slug') },
      ],
    },
  ]
}
