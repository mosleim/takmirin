import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [{ path: '/login', lazy: () => import('./pages/login') }]
