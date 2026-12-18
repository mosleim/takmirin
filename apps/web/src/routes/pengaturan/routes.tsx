import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/pengaturan/profil', lazy: () => import('./pages/pengaturan_profil') },
  { path: '/pengaturan/kop', lazy: () => import('./pages/pengaturan_kop') },
  { path: '/pengaturan/penomoran', lazy: () => import('./pages/pengaturan_penomoran') },
  { path: '/pengaturan/modul', lazy: () => import('./pages/pengaturan_modul') },
  { path: '/pengaturan/pengguna', lazy: () => import('./pages/pengaturan_pengguna') },
  { path: '/pengaturan/situs', lazy: () => import('./pages/pengaturan_situs') },
]
