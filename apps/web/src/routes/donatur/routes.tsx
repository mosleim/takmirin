import type { LoaderFunctionArgs, RouteObject } from 'react-router'
import { requireModule, requirePermission } from '@/lib/guards'

/** Modul masjid wajib aktif (kalau tidak -> /404), lalu izin `donors:read` (kalau tidak -> /403). */
async function guard(args: LoaderFunctionArgs) {
  await requireModule('masjid')(args)
  return requirePermission('donors:read')(args)
}

export const routes: RouteObject[] = [
  { path: '/donatur', loader: guard, lazy: () => import('./pages/donatur') },
  { path: '/donatur/:id', loader: guard, lazy: () => import('./pages/donatur__id') },
  { path: '/donasi', loader: guard, lazy: () => import('./pages/donasi') },
]
