import { redirect } from 'react-router'
import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/surat', loader: () => redirect('/surat/masuk') },
  { path: '/surat/masuk', lazy: () => import('./pages/surat_masuk') },
  { path: '/surat/masuk/:id', lazy: () => import('./pages/surat_masuk__id') },
]
