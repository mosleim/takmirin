import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/lainnya', lazy: () => import('./MorePage') },
  { path: '/profil', lazy: () => import('./ProfilePage') },
]
