import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/jadwal/kajian', lazy: () => import('./pages/jadwal_kajian') },
  { path: '/jadwal/kajian/:id', lazy: () => import('./pages/jadwal_kajian__id') },
]
