import type { RouteObject } from 'react-router'
import { requirePermission } from '@/lib/guards'

export const routes: RouteObject[] = [
  {
    path: '/organisasi/struktur',
    loader: requirePermission('structure:read'),
    lazy: () => import('./pages/organisasi_struktur'),
  },
  {
    path: '/organisasi/periode',
    loader: requirePermission('structure:read'),
    lazy: () => import('./pages/organisasi_periode'),
  },
  {
    path: '/organisasi/anggota',
    loader: requirePermission('members:read'),
    lazy: () => import('./pages/organisasi_anggota'),
  },
  {
    path: '/organisasi/anggota/:id',
    loader: requirePermission('members:read'),
    lazy: () => import('./pages/organisasi_anggota__id'),
  },
]
