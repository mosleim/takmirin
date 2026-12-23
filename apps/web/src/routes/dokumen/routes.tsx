import type { RouteObject } from 'react-router'
import { requirePermission } from '@/lib/guards'

export const routes: RouteObject[] = [
  {
    path: '/dokumen',
    loader: requirePermission('documents:read'),
    lazy: () => import('./pages/dokumen'),
  },
  {
    path: '/dokumen/baru',
    loader: requirePermission('documents:write'),
    lazy: () => import('./pages/dokumen_baru'),
  },
  {
    path: '/dokumen/:id',
    loader: requirePermission('documents:read'),
    lazy: () => import('./pages/dokumen__id'),
  },
  { path: '/audit', loader: requirePermission('audit:read'), lazy: () => import('./pages/audit') },
  // Publik (tanpa login): di luar cangkang privat dan pemeriksaan organisasi (VERIFY_PATH di routes/index.tsx).
  { path: '/verifikasi/:code', lazy: () => import('./pages/verifikasi__code') },
]
