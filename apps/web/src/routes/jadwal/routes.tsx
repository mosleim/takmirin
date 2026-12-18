import type { LoaderFunctionArgs, RouteObject } from 'react-router'
import { requireModule, requirePermission } from '@/lib/guards'

/** Modul masjid wajib aktif (kalau tidak -> /404), lalu izin `schedule:read` (kalau tidak -> /403). */
async function guard(args: LoaderFunctionArgs) {
  await requireModule('masjid')(args)
  return requirePermission('schedule:read')(args)
}

export const routes: RouteObject[] = [{ path: '/jadwal', loader: guard, lazy: () => import('./pages/jadwal') }]

/** Halaman publik `/p/:orgSlug/jadwal` (tanpa login). */
export const publicRoutes: RouteObject[] = [{ path: 'jadwal', lazy: () => import('./public/PublicJadwalPage') }]
