import { redirect } from 'react-router'
import type { RouteObject } from 'react-router'
import { requireAuth, requirePermission } from '@/lib/guards'

export const routes: RouteObject[] = [
  {
    // Tab pertama yang boleh dilihat; tanpa izin surat sama sekali -> /403.
    path: '/surat',
    loader: async (args) => {
      const me = await requireAuth(args)
      if (me.permissions.includes('letters_in:read')) return redirect('/surat/masuk')
      if (me.permissions.includes('letters_out:read')) return redirect('/surat/keluar')
      return redirect('/403')
    },
  },
  {
    path: '/surat/masuk',
    loader: requirePermission('letters_in:read'),
    lazy: () => import('./pages/surat_masuk'),
  },
  {
    path: '/surat/masuk/baru',
    loader: requirePermission('letters_in:write'),
    lazy: () => import('./pages/surat_masuk_form'),
  },
  {
    path: '/surat/masuk/:id',
    loader: requirePermission('letters_in:read'),
    lazy: () => import('./pages/surat_masuk__id'),
  },
  {
    path: '/surat/masuk/:id/ubah',
    loader: requirePermission('letters_in:write'),
    lazy: () => import('./pages/surat_masuk_form'),
  },
]
