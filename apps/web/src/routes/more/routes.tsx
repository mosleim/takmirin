import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/lainnya', lazy: () => import('./pages/lainnya') },
  { path: '/profil', lazy: () => import('./pages/profil') },
]
