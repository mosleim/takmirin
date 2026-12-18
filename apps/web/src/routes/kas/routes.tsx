import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/kas', lazy: () => import('./pages/kas') },
  { path: '/kas/laporan', lazy: () => import('./pages/kas_laporan') },
]
