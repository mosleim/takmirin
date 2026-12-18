import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/organisasi/struktur', lazy: () => import('./pages/organisasi_struktur') },
  { path: '/organisasi/periode', lazy: () => import('./pages/organisasi_periode') },
  { path: '/organisasi/anggota', lazy: () => import('./pages/organisasi_anggota') },
  { path: '/organisasi/anggota/:id', lazy: () => import('./pages/organisasi_anggota__id') },
]
