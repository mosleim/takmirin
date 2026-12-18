import type { RouteObject } from 'react-router'
import { requirePermission } from '@/lib/guards'

// Rute statis (`template`) diprioritaskan React Router di atas `:id`.
export const routes: RouteObject[] = [
  {
    path: '/surat/keluar',
    loader: requirePermission('letters_out:read'),
    lazy: () => import('./pages/surat_keluar'),
  },
  {
    path: '/surat/keluar/baru',
    loader: requirePermission('letters_out:write'),
    lazy: () => import('./pages/surat_keluar_baru'),
  },
  {
    path: '/surat/keluar/template',
    loader: requirePermission('letters_out:read'),
    lazy: () => import('./pages/surat_keluar_template'),
  },
  {
    path: '/surat/keluar/template/baru',
    loader: requirePermission('letters_out:write'),
    lazy: () => import('./pages/surat_keluar_template_form'),
  },
  {
    path: '/surat/keluar/template/:id',
    loader: requirePermission('letters_out:write'),
    lazy: () => import('./pages/surat_keluar_template_form'),
  },
  {
    path: '/surat/keluar/:id',
    loader: requirePermission('letters_out:read'),
    lazy: () => import('./pages/surat_keluar__id'),
  },
]
