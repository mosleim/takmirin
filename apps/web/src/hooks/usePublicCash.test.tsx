import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { usePublicCash } from './usePublicCash'

describe('usePublicCash', () => {
  it('tanpa slug tidak memanggil API', () => {
    const { result } = renderHookWithProviders(() => usePublicCash(undefined))
    expect(result.current.fetchStatus).toBe('idle')
  })

  it('memanggil laporan publik dengan parameter periode', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/public/al-hikmah/masjid/cash', ({ request }) => {
        url = request.url
        return HttpResponse.json({
          data: { period: 'monthly', from: '2026-07-01', to: '2026-07-31', opening_balance: 0, total_in: 1, total_out: 0, closing_balance: 1, by_category: [], transactions: [] },
        })
      }),
    )
    const { result } = renderHookWithProviders(() => usePublicCash('al-hikmah', { month: '2026-07' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(new URL(url).searchParams.get('month')).toBe('2026-07')
    expect(result.current.data?.data.closing_balance).toBe(1)
  })

  it('404 bila tidak dipublikasikan: error query tanpa retry', async () => {
    server.use(
      http.get('/api/v1/public/al-hikmah/masjid/cash', () =>
        HttpResponse.json({ type: 'about:blank', title: 'Not found', status: 404, code: 'NOT_FOUND', detail: 'Laporan kas tidak dipublikasikan' }, { status: 404 }),
      ),
    )
    const { result } = renderHookWithProviders(() => usePublicCash('al-hikmah'))
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect((result.current.error as unknown as Error).message).toBe('Laporan kas tidak dipublikasikan')
  })
})
