import type { RouteObject } from 'react-router'

export const routes: RouteObject[] = [
  { path: '/login', lazy: () => import('./LoginPage') },
  { path: '/lupa-sandi', lazy: () => import('./ForgotPasswordPage') },
  { path: '/atur-sandi', lazy: () => import('./ResetPasswordPage') },
]
