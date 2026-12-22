import { screen, waitFor, within } from '@testing-library/react'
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

describe('alamat pendek organisasi bawaan', () => {
  const full = {
    data: {
      ...site.data,
      nav: [
        { slug: '', title: 'Beranda' },
        { slug: 'struktur', title: 'Struktur' },
        { slug: 'jadwal', title: 'Jadwal' },
        { slug: 'tentang', title: 'Tentang' },
      ],
      pages: [{ slug: 'tentang', title: 'Tentang' }],
    },
  }
  const chart = () =>
    server.use(
      http.get('/api/v1/public/contoh/org-chart', () =>
        HttpResponse.json({ data: { period_name: '2025-2028', positions: [] } }),
      ),
    )
  const page = () =>
    server.use(
      http.get('/api/v1/public/contoh/pages/tentang', () =>
        HttpResponse.json({ data: { slug: 'tentang', title: 'Tentang Kami', content_md: 'Isi' } }),
      ),
    )
  const menu = () => within(screen.getByRole('navigation', { name: 'Menu situs' }))
  const hrefs = () => menu().getAllByRole('link').map((a) => a.getAttribute('href'))
  const SHORT = ['/', '/struktur', '/jadwal', '/halaman/tentang']

  function anonymousFull() {
    anonymous()
    server.use(
      http.get('/api/v1/public/contoh/site', () => HttpResponse.json(full)),
      http.get('/api/v1/public/contoh/schedules', () => HttpResponse.json({ data: [] })),
    )
  }

  it.each(['/struktur', '/halaman/tentang', '/jadwal'])('tanpa sesi: %s tampil publik dengan menu pendek', async (route) => {
    anonymousFull()
    chart()
    page()
    const { router } = open(route)
    expect(await screen.findByRole('link', { name: 'Masuk pengurus' })).toBeInTheDocument()
    expect(hrefs()).toEqual(SHORT)
    expect(router.state.location.pathname).toBe(route)
  })

  it('tanpa sesi: menu berpindah antara /, /jadwal, dan /struktur; rute pengurus tetap ke login', async () => {
    anonymousFull()
    chart()
    const { router } = open()
    await publicHome()
    await userEvent.click(menu().getByRole('link', { name: 'Jadwal' }))
    expect(await screen.findByRole('heading', { level: 1, name: /Jadwal/ })).toBeInTheDocument()
    await userEvent.click(menu().getByRole('link', { name: 'Struktur' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Struktur pengurus' })).toBeInTheDocument()
    for (const path of ['/jadwal/kajian', '/kas']) {
      await router.navigate(path)
      await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    }
  })

  it('dengan sesi: /struktur tetap publik', async () => {
    anonymousFull()
    chart()
    mockMe('sekretaris')
    const { router } = open('/struktur')
    expect(await screen.findByRole('heading', { level: 1, name: 'Struktur pengurus' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/struktur')
  })

  it('dengan sesi: /jadwal tetap layar pengurus', async () => {
    mockMe('sekretaris')
    const empty = () => HttpResponse.json({ data: [], meta: { page: 1, limit: 100, total: 0 } })
    server.use(
      http.get('/api/v1/masjid/schedules', empty),
      http.get('/api/v1/members', empty),
      http.get('/api/v1/notifications', empty),
      http.get('/api/v1/organization/settings', () => HttpResponse.json({ data: { timezone: 'Asia/Jakarta' } })),
    )
    open('/jadwal')
    await waitFor(() => expect(document.querySelector('a[href="/lainnya"]')).not.toBeNull())
    expect(screen.queryByRole('link', { name: 'Masuk pengurus' })).not.toBeInTheDocument()
  })

  it('login: "Lihat website publik" menuju / bila situs publik bawaan tersedia', async () => {
    anonymous()
    open('/login')
    expect(await screen.findByRole('link', { name: 'Lihat website publik' })).toHaveAttribute('href', '/')
  })

  it('tanpa situs publik bawaan: /struktur -> 404', async () => {
    const { router } = open('/struktur')
    await waitFor(() => expect(router.state.location.pathname).toBe('/404'))
  })
})
