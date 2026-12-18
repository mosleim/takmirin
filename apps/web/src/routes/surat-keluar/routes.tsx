import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/surat/keluar', lazy: () => import('./pages/surat_keluar') },
  { path: '/surat/keluar/baru', lazy: () => import('./pages/surat_keluar_baru') },
  { path: '/surat/keluar/:id', lazy: () => import('./pages/surat_keluar__id') },
]
