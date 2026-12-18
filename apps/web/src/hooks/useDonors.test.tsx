import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { getGetDonorQueryKey } from '@/lib/api-generated/donors/donors'
import { useDonor, useDonorMutations, useDonorsList } from './useDonors'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

describe('useDonors', () => {
  it('menerjemahkan q/sort/halaman ke query string', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/masjid/donors', ({ request }) => {
        url = request.url
        return HttpResponse.json({ data: [], meta: { page: 2, limit: 10, total: 0 } })
      }),
    )
    const { result } = renderHookWithProviders(() => useDonorsList({ q: 'umar', sort: '-name', page: 2, limit: 10 }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const q = new URL(url).searchParams
    expect([q.get('q'), q.get('sort'), q.get('page'), q.get('limit')]).toEqual(['umar', '-name', '2', '10'])
  })

  it('detail idle tanpa id', () => {
    const { result } = renderHookWithProviders(() => useDonor(undefined))
    expect(result.current.fetchStatus).toBe('idle')
  })

  it('update: invalidasi detail dan daftar + toast sukses', async () => {
    let lists = 0
    server.use(
      http.get('/api/v1/masjid/donors', () => {
        lists++
        return HttpResponse.json({ data: [], meta: { page: 1, limit: 20, total: 0 } })
      }),
      http.get('/api/v1/masjid/donors/d1', () => HttpResponse.json({ data: { id: 'd1', name: 'A' } })),
      http.patch('/api/v1/masjid/donors/d1', () => HttpResponse.json({ data: { id: 'd1', name: 'B' } })),
    )
    const { result, client } = renderHookWithProviders(() => ({ l: useDonorsList(), d: useDonor('d1'), m: useDonorMutations() }))
    await waitFor(() => expect(result.current.l.isSuccess && result.current.d.isSuccess).toBe(true))
    await act(() => result.current.m.update.mutateAsync({ id: 'd1', data: { name: 'B' } }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Donatur disimpan'))
    await waitFor(() => expect(lists).toBeGreaterThan(1))
    await waitFor(() => expect(client.getQueryState(getGetDonorQueryKey('d1'))?.dataUpdateCount).toBeGreaterThan(1))
  })

  it('hapus donatur dengan donasi pending: toast memakai detail 409', async () => {
    server.use(
      http.delete('/api/v1/masjid/donors/d1', () =>
        HttpResponse.json({ type: 'about:blank', title: 'Conflict', status: 409, code: 'CONFLICT', detail: 'Donatur masih memiliki 2 donasi yang menunggu konfirmasi' }, { status: 409 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useDonorMutations())
    await act(async () => {
      await result.current.remove.mutateAsync({ id: 'd1' }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Donatur masih memiliki 2 donasi yang menunggu konfirmasi')
  })
})
