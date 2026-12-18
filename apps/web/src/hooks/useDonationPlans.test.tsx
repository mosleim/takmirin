import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { getListDonationPlansQueryKey } from '@/lib/api-generated/donors/donors'
import { useDonationPlanMutations, useDonationPlansList } from './useDonationPlans'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

const empty = { data: [], meta: { page: 1, limit: 20, total: 0 } }

describe('useDonationPlans', () => {
  it('menerjemahkan donor_id/q ke query string', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/masjid/donation-plans', ({ request }) => {
        url = request.url
        return HttpResponse.json(empty)
      }),
    )
    const { result } = renderHookWithProviders(() => useDonationPlansList({ donor_id: 'd1', q: 'bul' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const q = new URL(url).searchParams
    expect([q.get('donor_id'), q.get('q')]).toEqual(['d1', 'bul'])
  })

  it('create: invalidasi daftar + toast; body diteruskan apa adanya', async () => {
    let lists = 0
    let body: unknown
    server.use(
      http.get('/api/v1/masjid/donation-plans', () => {
        lists++
        return HttpResponse.json(empty)
      }),
      http.post('/api/v1/masjid/donation-plans', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: { id: 'p1' } }, { status: 201 })
      }),
    )
    const { result, client } = renderHookWithProviders(() => ({ l: useDonationPlansList(), m: useDonationPlanMutations() }))
    await waitFor(() => expect(result.current.l.isSuccess).toBe(true))
    const data = { donor_id: 'd1', amount: 50000, frequency: 'monthly' as const, day_of_month: 5, start_on: '2026-01-01' }
    await act(() => result.current.m.create.mutateAsync({ data }))
    expect(body).toEqual(data)
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Donasi rutin dibuat'))
    await waitFor(() => expect(lists).toBeGreaterThan(1))
    expect(client.getQueryState(getListDonationPlansQueryKey())?.dataUpdateCount).toBeGreaterThan(1)
  })

  it('galat validasi 422: toast detail untuk update dan hapus', async () => {
    server.use(
      http.patch('/api/v1/masjid/donation-plans/p1', () =>
        HttpResponse.json({ type: 'about:blank', title: 'Validation failed', status: 422, code: 'VALIDATION_ERROR', detail: 'Wajib diisi 1-28 untuk donasi bulanan' }, { status: 422 }),
      ),
      http.delete('/api/v1/masjid/donation-plans/p1', () => new HttpResponse(null, { status: 204 })),
    )
    const { result } = renderHookWithProviders(() => useDonationPlanMutations())
    await act(async () => {
      await result.current.update.mutateAsync({ id: 'p1', data: { day_of_month: 30 } }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Wajib diisi 1-28 untuk donasi bulanan')
    await act(() => result.current.remove.mutateAsync({ id: 'p1' }))
    expect(toast.success).toHaveBeenCalledWith('Donasi rutin dihapus')
  })
})
