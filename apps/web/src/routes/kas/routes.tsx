import type { LoaderFunctionArgs, RouteObject } from 'react-router'
import { requireModule, requirePermission } from '@/lib/guards'

/** Modul masjid wajib aktif (kalau tidak -> /404), lalu izin kas (kalau tidak -> /403). */
const guard = (permission: 'kas:read' | 'kas:report') => async (args: LoaderFunctionArgs) => {
  await requireModule('masjid')(args)
  return requirePermission(permission)(args)
}

export const routes: RouteObject[] = [
  { path: '/kas', loader: guard('kas:read'), lazy: () => import('./pages/kas') },
  { path: '/kas/laporan', loader: guard('kas:report'), lazy: () => import('./pages/kas_laporan') },
]

/** Halaman publik `/p/:orgSlug/laporan-kas` (tanpa login; 404 bila setting publik OFF). */
export const publicRoutes: RouteObject[] = [{ path: 'laporan-kas', lazy: () => import('./public/PublicLaporanKasPage') }]
