import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { queryClient } from '@/lib/guards'
import { appRoutes } from '@/routes'
import { renderRoutes } from '@/test/render'
import { mockAnonymous, server } from '@/test/server'

const problem = (code: string) =>
  HttpResponse.json({ type: 'about:blank', title: 'Not Found', status: 404, code }, { status: 404 })
const open = (route: string) => renderRoutes(appRoutes, { route, client: queryClient })
const notFoundTitle = () => screen.findByRole('heading', { level: 1, name: 'Organisasi tidak ditemukan' })
const loginForm = () => screen.findByRole('button', { name: 'Masuk' })

beforeEach(() => queryClient.clear())

describe('host tanpa organisasi', () => {
  // di host seperti ini endpoint non-publik juga menjawab ORG_NOT_FOUND
  beforeEach(() => {
    server.use(
      http.get('/api/v1/public/default-site', () => problem('ORG_NOT_FOUND')),
      http.get('/api/v1/auth/me', () => problem('ORG_NOT_FOUND')),
    )
  })

  it.each(['/login', '/', '/struktur', '/profil'])('%s menampilkan halaman organisasi tidak ditemukan', async (route) => {
    const { router } = open(route)
    expect(await notFoundTitle()).toBeInTheDocument()
    expect(screen.getByText('Periksa kembali alamat yang Anda buka.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(route)
    // Beranda ada di host yang sama, jadi tombol ke sana tidak berguna
    expect(screen.queryByRole('link', { name: 'Kembali ke Beranda' })).not.toBeInTheDocument()
  })
})

describe('host dikenal atau tidak diketahui', () => {
  beforeEach(() => mockAnonymous())

  it('situs publik mati (NOT_FOUND): /login tetap menampilkan form masuk', async () => {
    server.use(http.get('/api/v1/public/default-site', () => problem('NOT_FOUND')))
    open('/login')
    expect(await loginForm()).toBeInTheDocument()
  })

  it('default-site gagal jaringan: /login tetap tampil', async () => {
    server.use(http.get('/api/v1/public/default-site', () => HttpResponse.error()))
    open('/login')
    expect(await loginForm()).toBeInTheDocument()
  })
})
