import { createBrowserRouter } from 'react-router'
import type { RouteObject } from 'react-router'
import { buildPublicRoutes } from './publik/routes'

type FeatureRoutes = { routes?: RouteObject[]; publicRoutes?: RouteObject[] }

// Setiap fitur mengekspor `routes` (dan opsional `publicRoutes`) dari src/routes/<fitur>/routes.tsx.
const modules = import.meta.glob<FeatureRoutes>(['./*/routes.tsx', '!./publik/routes.tsx'], {
  eager: true,
})

const features = Object.values(modules)

export const appRoutes: RouteObject[] = [
  ...features.flatMap((m) => m.routes ?? []),
  ...buildPublicRoutes(features.flatMap((m) => m.publicRoutes ?? [])),
  { path: '*', lazy: () => import('./not-found') },
]

export const router = createBrowserRouter(appRoutes)
