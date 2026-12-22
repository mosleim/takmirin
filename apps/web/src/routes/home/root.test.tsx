import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { queryClient } from '@/lib/guards'
import { appRoutes } from '@/routes'
import { renderRoutes } from '@/test/render'
import { meFor, mockMe, server, unauthorized } from '@/test/server'

const site = {
  data: {
    org: {
      name: 'Masjid Contoh',
      short_name: 'MC',
      slug: 'contoh',
      kind: 'masjid',
      address: null,
      phone: null,
      email: null,
      website: null,
      logo_url: null,
    },
    enabled_modules: [],
    masjid_cash_public: false,
    nav: [{ slug: '', title: 'Beranda' }],
    pages: [],
  },
}
const open = (route = '/') => renderRoutes(appRoutes, { route, client: queryClient })
const publicHome = () => screen.findByRole('heading', { level: 1, name: 'Masjid Contoh' })
const loginForm = () => screen.findByRole('button', { name: 'Masuk' })

function anonymous() {
  server.use(
    http.get('/api/v1/auth/me', unauthorized),
    http.get('/api/v1/public/default-site', () => HttpResponse.json({ data: { org_slug: 'contoh' } })),
    http.get('/api/v1/public/contoh/site', () => HttpResponse.json(site)),
  )
}

beforeEach(() => queryClient.clear())

describe('rute /', () => {
  it('tanpa sesi: beranda publik tampil di / (tanpa redirect)', async () => {
    anonymous()
    const { router } = open()
    expect(await publicHome()).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(screen.getByRole('link', { name: 'Masuk pengurus' })).toHaveAttribute('href', '/login')
    for (const link of screen.getAllByRole('link', { name: 'Beranda' })) expect(link).toHaveAttribute('href', '/')
  })

  it('tanpa sesi: "Masuk pengurus" membuka login; rute privat tetap ke /login', async () => {
    anonymous()
    const { router } = open()
    await publicHome()
    await userEvent.click(screen.getByRole('link', { name: 'Masuk pengurus' }))
    expect(await loginForm()).toBeInTheDocument()

    await router.navigate('/')
    await publicHome()
    await router.navigate('/profil')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?next=%2Fprofil')
  })

  it('dengan sesi: dashboard, situs publik tidak diminta', async () => {
    mockMe('anggota')
    server.use(http.get('/api/v1/dashboard', () => HttpResponse.json({ data: { my_pending_dispositions: 0 } })))
    open()
    expect(await screen.findByRole('region', { name: 'Sapaan' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Masuk pengurus' })).not.toBeInTheDocument()
  })

  it('access token kedaluwarsa: sesi dipulihkan lalu dashboard (bukan beranda publik)', async () => {
    let refreshed = false
    server.use(
      http.get('/api/v1/auth/me', () => (refreshed ? HttpResponse.json(meFor('anggota')) : unauthorized())),
      http.post('/api/v1/auth/refresh', () => {
        refreshed = true
        return HttpResponse.json({ data: { ok: true } })
      }),
      http.get('/api/v1/dashboard', () => HttpResponse.json({ data: { my_pending_dispositions: 0 } })),
    )
    open()
    expect(await screen.findByRole('region', { name: 'Sapaan' })).toBeInTheDocument()
  })

  it('situs publik bawaan tidak tersedia: jatuh ke /login', async () => {
    server.use(
      http.get('/api/v1/auth/me', unauthorized),
      http.get('/api/v1/public/default-site', () => new HttpResponse(null, { status: 404 })),
    )
    const { router } = open()
    expect(await loginForm()).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })
})
