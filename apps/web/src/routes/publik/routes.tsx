import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = []

/** Halaman publik di bawah /p/:orgSlug; fitur lain menambahkan children lewat `publicRoutes`. */
export function buildPublicRoutes(extra: RouteObject[]): RouteObject[] {
  return [
    {
      path: '/p/:orgSlug',
      children: [{ index: true, lazy: () => import('./pages/index') }, ...extra],
    },
  ]
}
