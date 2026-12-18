import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { usePublicMasjid } from './usePublicMasjid'

describe('usePublicMasjid', () => {
  it('memuat jadwal & kajian publik tanpa memanggil getMe', async () => {
    let meCalled = false
    let month: string | null = null
    server.use(
      http.get('/api/v1/auth/me', () => {
        meCalled = true
        return HttpResponse.json({}, { status: 401 })
      }),
      http.get('/api/v1/public/al-hikmah/masjid/schedules', ({ request }) => {
        month = new URL(request.url).searchParams.get('month')
        return HttpResponse.json({ data: { month: '2026-03', items: [] } })
      }),
      http.get('/api/v1/public/al-hikmah/masjid/kajian', () =>
        HttpResponse.json({ data: [{ id: 'k1', title: 'Fikih' }], meta: { page: 1, limit: 20, total: 1 } }),
      ),
    )
    const { result } = renderHookWithProviders(() => usePublicMasjid('al-hikmah', { month: '2026-03' }))
    await waitFor(() => expect(result.current.schedules.isSuccess && result.current.kajian.isSuccess).toBe(true))
    expect(month).toBe('2026-03')
    expect(result.current.kajian.data?.data[0].title).toBe('Fikih')
    expect(meCalled).toBe(false)
  })

  it('tanpa slug tidak memanggil API', () => {
    const { result } = renderHookWithProviders(() => usePublicMasjid(undefined))
    expect(result.current.schedules.fetchStatus).toBe('idle')
    expect(result.current.kajian.fetchStatus).toBe('idle')
  })

  it('modul mati: 404 MODULE_DISABLED menjadi galat', async () => {
    server.use(
      http.get('/api/v1/public/al-hikmah/masjid/schedules', () =>
        HttpResponse.json({ type: 'about:blank', title: 'x', status: 404, code: 'MODULE_DISABLED', detail: 'Modul masjid tidak aktif' }, { status: 404 }),
      ),
      http.get('/api/v1/public/al-hikmah/masjid/kajian', () =>
        HttpResponse.json({ type: 'about:blank', title: 'x', status: 404, code: 'MODULE_DISABLED', detail: 'Modul masjid tidak aktif' }, { status: 404 }),
      ),
    )
    const { result } = renderHookWithProviders(() => usePublicMasjid('al-hikmah'))
    await waitFor(() => expect(result.current.schedules.isError).toBe(true))
    expect((result.current.schedules.error as { code?: string }).code).toBe('MODULE_DISABLED')
  })
})
