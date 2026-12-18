import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/dokumen', lazy: () => import('./pages/dokumen') },
  { path: '/dokumen/baru', lazy: () => import('./pages/dokumen_baru') },
  { path: '/dokumen/:id', lazy: () => import('./pages/dokumen__id') },
  { path: '/audit', lazy: () => import('./pages/audit') },
  { path: '/verifikasi/:code', lazy: () => import('./pages/verifikasi__code') },
]
