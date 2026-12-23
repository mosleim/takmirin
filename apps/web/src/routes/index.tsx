import { createBrowserRouter } from 'react-router'
import type { RouteObject } from 'react-router'
import { publicTwinPath, requireAuthOrPublicHome, requireKnownOrg } from '@/lib/guards'
import { OrgNotFoundPage } from './more/OrgNotFoundPage'
import { RouteErrorPage } from './more/RouteErrorPage'
import { buildPublicRoutes } from './publik/routes'

type FeatureRoutes = { routes?: RouteObject[]; publicRoutes?: RouteObject[] }

// Setiap fitur mengekspor `routes` (dan opsional `publicRoutes`) dari src/routes/<fitur>/routes.tsx.
const modules = import.meta.glob<FeatureRoutes>(['./*/routes.tsx', '!./publik/routes.tsx'], {
  eager: true,
})

const features = Object.values(modules)

// Rute di luar cangkang privat (tanpa login). Semua rute fitur lain berada di bawah AppLayout + requireAuth.
// VERIFY_PATH juga di luar rute akar: QR tercetak pada domain lama/slug lama harus tetap terbuka.
const VERIFY_PATH = '/verifikasi/:code'
// Lupa/atur sandi dibuka tanpa sesi, tetapi tetap di bawah pemeriksaan organisasi host (akunnya milik satu organisasi).
const OPEN_PATHS = new Set(['/login', '/lupa-sandi', '/atur-sandi', VERIFY_PATH])

const featureRoutes = features.flatMap((m) => m.routes ?? [])

// Tiap rute tingkat atas punya batas galat sendiri agar kegagalan loader (mis. 500 dari /auth/me) tidak jatuh ke halaman bawaan React Router.
const withErrorBoundary = (r: RouteObject): RouteObject => ({ ...r, ErrorBoundary: r.ErrorBoundary ?? RouteErrorPage }) as RouteObject

const baseRoutes: RouteObject[] = [
  ...featureRoutes.filter((r) => r.path !== undefined && r.path !== VERIFY_PATH && OPEN_PATHS.has(r.path)),
  ...buildPublicRoutes(features.flatMap((m) => m.publicRoutes ?? [])),
  { path: '/403', lazy: () => import('./more/ForbiddenPage') },
  { path: '/404', lazy: () => import('./more/NotFoundPage') },
  {
    loader: requireAuthOrPublicHome,
    // dari/ke alamat kembar (bisa tampil sebagai halaman publik tanpa sesi) wajib memeriksa sesi lagi
    shouldRevalidate: ({ currentUrl, nextUrl, defaultShouldRevalidate }) =>
      !!publicTwinPath(currentUrl.pathname) || !!publicTwinPath(nextUrl.pathname) || defaultShouldRevalidate,
    lazy: () => import('./home/RootShell'),
    children: featureRoutes.filter((r) => !(r.path !== undefined && OPEN_PATHS.has(r.path))),
  },
  { path: '*', lazy: () => import('./more/NotFoundPage') },
]

// Rute akar tanpa path: di host tanpa organisasi, galat loadernya menggantikan seluruh aplikasi.
export const appRoutes: RouteObject[] = [
  {
    loader: requireKnownOrg,
    // host tidak berubah selama satu sesi SPA: cukup diperiksa sekali
    shouldRevalidate: () => false,
    ErrorBoundary: OrgNotFoundPage,
    children: baseRoutes.map(withErrorBoundary),
  },
  ...featureRoutes.filter((r) => r.path === VERIFY_PATH).map(withErrorBoundary),
]

export const router = createBrowserRouter(appRoutes)
