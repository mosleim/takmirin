import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/notifikasi', lazy: () => import('./pages/notifikasi') },
]
