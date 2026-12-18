import type { RouteObject } from 'react-router'
import { requirePermission } from '@/lib/guards'

// Hub `/pengaturan` terbuka untuk semua yang login (isinya disaring izin); sub-halaman dijaga izin masing-masing.
export const routes: RouteObject[] = [
  { path: '/pengaturan', lazy: () => import('./pages/pengaturan') },
  {
    path: '/pengaturan/profil',
    loader: requirePermission('org:write'),
    lazy: () => import('./pages/pengaturan_profil'),
  },
  {
    path: '/pengaturan/kop',
    loader: requirePermission('org:write'),
    lazy: () => import('./pages/pengaturan_kop'),
  },
  {
    path: '/pengaturan/penomoran',
    loader: requirePermission('org:write'),
    lazy: () => import('./pages/pengaturan_penomoran'),
  },
  {
    path: '/pengaturan/modul',
    loader: requirePermission('org:write'),
    lazy: () => import('./pages/pengaturan_modul'),
  },
  {
    path: '/pengaturan/pengguna',
    loader: requirePermission('users:manage'),
    lazy: () => import('./pages/pengaturan_pengguna'),
  },
  {
    path: '/pengaturan/situs',
    loader: requirePermission('pages:write'),
    lazy: () => import('./pages/pengaturan_situs'),
  },
  {
    path: '/pengaturan/situs/baru',
    loader: requirePermission('pages:write'),
    lazy: () => import('./pages/pengaturan_situs_editor'),
  },
  {
    path: '/pengaturan/situs/:id',
    loader: requirePermission('pages:write'),
    lazy: () => import('./pages/pengaturan_situs_editor'),
  },
]
