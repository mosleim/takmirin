import type { LoaderFunctionArgs, RouteObject } from 'react-router'
import { requireModule, requirePermission } from '@/lib/guards'

/** Modul masjid wajib aktif (kalau tidak -> /404), lalu izin `kajian:read` (kalau tidak -> /403). */
async function guard(args: LoaderFunctionArgs) {
  await requireModule('masjid')(args)
  return requirePermission('kajian:read')(args)
}

export const routes: RouteObject[] = [
  { path: '/jadwal/kajian', loader: guard, lazy: () => import('./pages/jadwal_kajian') },
  { path: '/jadwal/kajian/:id', loader: guard, lazy: () => import('./pages/jadwal_kajian__id') },
]

/** Halaman publik `/p/:orgSlug/kajian` (tanpa login). */
export const publicRoutes: RouteObject[] = [{ path: 'kajian', lazy: () => import('./public/PublicKajianPage') }]
