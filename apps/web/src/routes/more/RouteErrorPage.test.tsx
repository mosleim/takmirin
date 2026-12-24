import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type { RouteObject } from 'react-router'
import { queryClient, requireAuth } from '@/lib/guards'
import { renderRoutes } from '@/test/render'
import { server } from '@/test/server'
import { RouteErrorPage } from './RouteErrorPage'

beforeEach(() => queryClient.clear())

describe('RouteErrorPage', () => {
  it('500 dari /auth/me pada loader -> halaman galat bermerek, bukan halaman bawaan React Router', async () => {
    server.use(
      http.get('/api/v1/auth/me', () => HttpResponse.json({ code: 'INTERNAL', status: 500, title: 'x' }, { status: 500 })),
    )
    const routes: RouteObject[] = [
      { path: '/', loader: requireAuth, element: <p>Beranda</p>, ErrorBoundary: RouteErrorPage },
    ]
    renderRoutes(routes, { route: '/' })
    expect(await screen.findByRole('heading', { name: 'Terjadi gangguan' })).toBeInTheDocument()
    expect(screen.getByText('500')).toBeInTheDocument()
    expect(screen.queryByText(/Unexpected Application Error/i)).toBeNull()
  })
  it('ORG_BLOCKED -> menjelaskan bahwa organisasi dinonaktifkan', async () => {
    server.use(
      http.get('/api/v1/auth/me', () =>
        HttpResponse.json({ code: 'ORG_BLOCKED', status: 403, title: 'x' }, { status: 403 }),
      ),
    )
    const routes: RouteObject[] = [
      { path: '/', loader: requireAuth, element: <p>Beranda</p>, ErrorBoundary: RouteErrorPage },
    ]
    renderRoutes(routes, { route: '/' })
    expect(await screen.findByRole('heading', { name: 'Organisasi dinonaktifkan' })).toBeInTheDocument()
    expect(screen.getByText('403')).toBeInTheDocument()
  })
})
