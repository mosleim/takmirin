import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/donatur', lazy: () => import('./pages/donatur') },
  { path: '/donasi', lazy: () => import('./pages/donasi') },
]
