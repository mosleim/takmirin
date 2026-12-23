import { onlineManager } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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

// QR tercetak pada domain lama / slug lama: API verifikasi tetap menjawab, jadi halamannya harus tampil.
describe('/verifikasi di host tanpa organisasi', () => {
  beforeEach(() => {
    server.use(http.get('/api/v1/public/default-site', () => problem('ORG_NOT_FOUND')))
  })

  it('hasil verifikasi tetap tampil', async () => {
    server.use(
      http.get('/api/v1/public/verify/ABCD2345XYZ9', () =>
        HttpResponse.json({ data: { valid: true, verify_code: 'ABCD2345XYZ9', title: 'SK', status: 'signed' } }),
      ),
    )
    open('/verifikasi/ABCD2345XYZ9')
    expect(await screen.findByRole('heading', { name: 'Dokumen sah' })).toBeInTheDocument()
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

describe('pemeriksaan organisasi tidak menahan aplikasi', () => {
  beforeEach(() => mockAnonymous())
  afterEach(() => onlineManager.setOnline(true))

  it('default-site tidak pernah menjawab: /login tetap tampil setelah batas waktu', async () => {
    server.use(http.get('/api/v1/public/default-site', () => delay('infinite')))
    open('/login')
    expect(await screen.findByRole('button', { name: 'Masuk' }, { timeout: 8000 })).toBeInTheDocument()
  }, 10000)

  it('browser offline saat muat awal: permintaan tidak ditunda, /login tampil', async () => {
    server.use(http.get('/api/v1/public/default-site', () => HttpResponse.error()))
    onlineManager.setOnline(false)
    open('/login')
    // lebih cepat dari batas waktu: gagal langsung, bukan menunggu dijeda
    expect(await screen.findByRole('button', { name: 'Masuk' }, { timeout: 2000 })).toBeInTheDocument()
  })

  it('offline lalu parameter pencarian berubah: navigasi jalan tanpa memeriksa lagi', async () => {
    let calls = 0
    server.use(
      http.get('/api/v1/public/default-site', () => {
        calls += 1
        return problem('NOT_FOUND')
      }),
    )
    const { router } = open('/login')
    await loginForm()
    const before = calls
    onlineManager.setOnline(false)
    void router.navigate('/login?next=%2Fprofil')
    await waitFor(() => expect(router.state.location.search).toBe('?next=%2Fprofil'), { timeout: 2000 })
    expect(router.state.navigation.state).toBe('idle')
    expect(calls).toBe(before)
  })
})
