import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { usePublicOrgChart } from './usePublicOrgChart'
import { usePublicPage } from './usePublicPage'
import { usePublicSite } from './usePublicSite'

const problem404 = () =>
  HttpResponse.json(
    { type: 'about:blank', title: 'Not Found', status: 404, code: 'NOT_FOUND', detail: 'Situs tidak ditemukan' },
    { status: 404 },
  )

describe('hook situs publik (tanpa sesi)', () => {
  it('usePublicSite memanggil /public/{slug}/site tanpa memanggil getMe', async () => {
    let meCalled = false
    server.use(
      http.get('/api/v1/auth/me', () => {
        meCalled = true
        return HttpResponse.json({}, { status: 401 })
      }),
      http.get('/api/v1/public/al-hikmah/site', () =>
        HttpResponse.json({ data: { nav: [{ slug: '', title: 'Beranda' }], pages: [] } }),
      ),
    )
    const { result } = renderHookWithProviders(() => usePublicSite('al-hikmah'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.data.nav[0].title).toBe('Beranda')
    expect(meCalled).toBe(false)
  })

  it('tanpa slug tidak memanggil API', () => {
    const { result } = renderHookWithProviders(() => usePublicSite(undefined))
    expect(result.current.fetchStatus).toBe('idle')
  })

  it('usePublicPage mengirim slug halaman; 404 menjadi galat', async () => {
    server.use(
      http.get('/api/v1/public/al-hikmah/pages/tentang', () =>
        HttpResponse.json({ data: { slug: 'tentang', title: 'Tentang', content_md: '# x', published_at: null } }),
      ),
      http.get('/api/v1/public/al-hikmah/pages/draf', problem404),
    )
    const ok = renderHookWithProviders(() => usePublicPage('al-hikmah', 'tentang'))
    await waitFor(() => expect(ok.result.current.isSuccess).toBe(true))
    expect(ok.result.current.data?.data.title).toBe('Tentang')
    const bad = renderHookWithProviders(() => usePublicPage('al-hikmah', 'draf'))
    await waitFor(() => expect(bad.result.current.isError).toBe(true))
  })

  it('usePublicOrgChart membaca bagan', async () => {
    server.use(
      http.get('/api/v1/public/al-hikmah/org-chart', () =>
        HttpResponse.json({ data: { period_name: '2026-2029', positions: [] } }),
      ),
    )
    const { result } = renderHookWithProviders(() => usePublicOrgChart('al-hikmah'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.data.period_name).toBe('2026-2029')
  })
})
