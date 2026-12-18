import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [{ path: '/jadwal', lazy: () => import('./pages/jadwal') }]
