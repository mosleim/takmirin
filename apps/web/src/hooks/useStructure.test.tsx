import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/render'
import { useOrgChart } from './useOrgChart'
import { useActivatePeriod, usePeriods } from './usePeriods'
import { useCreateAssignment, usePositionsList, usePositionsTree } from './usePositions'

const toast = { success: vi.fn(), error: vi.fn() }
vi.mock('sonner', () => ({
  toast: { success: (m: string) => toast.success(m), error: (m: string) => toast.error(m) },
}))

afterEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

const list = { data: [], meta: { page: 1, limit: 20, total: 0 } }

describe('usePeriods', () => {
  it('menerjemahkan parameter ke query string dan memakai kunci /periods', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/periods', ({ request }) => {
        url = request.url
        return HttpResponse.json(list)
      }),
    )
    const { result, client } = renderHookWithProviders(() =>
      usePeriods({ q: 'baru', sort: '-name' }),
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(new URL(url).searchParams.get('q')).toBe('baru')
    expect(new URL(url).searchParams.get('sort')).toBe('-name')
    expect(client.getQueryCache().getAll()[0]?.queryKey[0]).toBe('/api/v1/periods')
  })

  it('aktivasi: toast sukses + invalidasi periode, jabatan, bagan', async () => {
    server.use(
      http.post('/api/v1/periods/p1/activate', () => HttpResponse.json({ data: { id: 'p1' } })),
    )
    document.cookie = 'csrf_token=t; path=/'
    const { result, client } = renderHookWithProviders(() => useActivatePeriod())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ id: 'p1' }))
    const keys = spy.mock.calls.map((c) => (c[0]?.queryKey as string[])[0])
    expect(keys).toEqual(['/api/v1/periods', '/api/v1/positions', '/api/v1/org-chart'])
    expect(toast.success).toHaveBeenCalledWith('Periode diaktifkan')
  })

  it('galat: toast memakai ApiError.detail', async () => {
    server.use(
      http.post('/api/v1/periods/p1/activate', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Not found',
            status: 404,
            code: 'NOT_FOUND',
            detail: 'Periode tidak ditemukan',
          },
          { status: 404 },
        ),
      ),
    )
    document.cookie = 'csrf_token=t; path=/'
    const { result } = renderHookWithProviders(() => useActivatePeriod())
    await act(async () => {
      await result.current.mutateAsync({ id: 'p1' }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Periode tidak ditemukan')
  })
})

describe('usePositions / useOrgChart', () => {
  it('usePositionsTree mengirim tree=true dan period_id; usePositionsList tree=false', async () => {
    const urls: string[] = []
    server.use(
      http.get('/api/v1/positions', ({ request }) => {
        urls.push(request.url)
        return HttpResponse.json(list)
      }),
    )
    const a = renderHookWithProviders(() => usePositionsTree('per-1'))
    await waitFor(() => expect(a.result.current.isSuccess).toBe(true))
    const b = renderHookWithProviders(() => usePositionsList({ q: 'k' }))
    await waitFor(() => expect(b.result.current.isSuccess).toBe(true))
    const p0 = new URL(urls[0]!).searchParams
    expect(p0.get('tree')).toBe('true')
    expect(p0.get('period_id')).toBe('per-1')
    const p1 = new URL(urls[1]!).searchParams
    expect(p1.get('tree')).toBe('false')
    expect(p1.get('q')).toBe('k')
  })

  it('useOrgChart: tanpa periode tidak mengirim period_id', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/org-chart', ({ request }) => {
        url = request.url
        return HttpResponse.json({ data: { period: {}, positions: [] } })
      }),
    )
    const { result } = renderHookWithProviders(() => useOrgChart())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(new URL(url).searchParams.has('period_id')).toBe(false)
  })

  it('penetapan jabatan: invalidasi jabatan, bagan, anggota', async () => {
    server.use(
      http.post('/api/v1/positions/pos1/assignments', () =>
        HttpResponse.json({ data: { id: 'a1' } }, { status: 201 }),
      ),
    )
    document.cookie = 'csrf_token=t; path=/'
    const { result, client } = renderHookWithProviders(() => useCreateAssignment())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() =>
      result.current.mutateAsync({
        id: 'pos1',
        data: { member_id: 'm1', start_date: '2024-01-01' },
      }),
    )
    const keys = spy.mock.calls.map((c) => (c[0]?.queryKey as string[])[0])
    expect(keys).toEqual(['/api/v1/positions', '/api/v1/org-chart', '/api/v1/members'])
  })
})
