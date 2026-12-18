import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import {
  getGetCashSummaryQueryKey,
  getListCashTransactionsQueryKey,
} from '@/lib/api-generated/kas/kas'
import { useCashMutations, useCashSummary, useCashTransaction, useCashTransactions } from './useCash'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

const row = (id: string, balance_after: number) => ({
  id,
  occurred_on: '2026-07-01',
  type: 'in',
  category: 'infaq_jumat',
  amount: 1000,
  source: 'manual',
  balance_after,
})

describe('useCash', () => {
  it('menerjemahkan filter ke query string dan membawa balance_after apa adanya', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/masjid/cash/transactions', ({ request }) => {
        url = request.url
        return HttpResponse.json({ data: [row('t1', 987654)], meta: { page: 1, limit: 20, total: 1 } })
      }),
    )
    const { result } = renderHookWithProviders(() =>
      useCashTransactions({ from: '2026-07-01', to: '2026-07-31', type: 'in', category: 'zakat', q: 'honor', sort: '-occurred_on' }),
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const q = new URL(url).searchParams
    expect(q.get('from')).toBe('2026-07-01')
    expect(q.get('type')).toBe('in')
    expect(q.get('category')).toBe('zakat')
    expect(q.get('q')).toBe('honor')
    expect(q.get('sort')).toBe('-occurred_on')
    expect(result.current.data?.data[0].balance_after).toBe(987654) // tidak dihitung ulang di klien
  })

  it('detail idle tanpa id; ringkasan memakai kunci tetap', async () => {
    server.use(
      http.get('/api/v1/masjid/cash/summary', () =>
        HttpResponse.json({ data: { balance: 5000, month: '2026-07', month_in: 7000, month_out: 2000 } }),
      ),
    )
    const idle = renderHookWithProviders(() => useCashTransaction(undefined))
    expect(idle.result.current.fetchStatus).toBe('idle')
    const { result, client } = renderHookWithProviders(() => useCashSummary())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.data.balance).toBe(5000)
    expect(client.getQueryState(getGetCashSummaryQueryKey())).toBeDefined()
  })

  it('create: invalidasi daftar + ringkasan, toast sukses', async () => {
    let lists = 0
    let sums = 0
    server.use(
      http.get('/api/v1/masjid/cash/transactions', () => {
        lists++
        return HttpResponse.json({ data: [], meta: { page: 1, limit: 20, total: 0 } })
      }),
      http.get('/api/v1/masjid/cash/summary', () => {
        sums++
        return HttpResponse.json({ data: { balance: 0, month: '2026-07', month_in: 0, month_out: 0 } })
      }),
      http.post('/api/v1/masjid/cash/transactions', async ({ request }) => {
        const body = (await request.json()) as { amount: number }
        return HttpResponse.json({ data: row('new', body.amount) }, { status: 201 })
      }),
    )
    const { result, client } = renderHookWithProviders(() => ({ l: useCashTransactions(), s: useCashSummary(), m: useCashMutations() }))
    await waitFor(() => expect(result.current.l.isSuccess && result.current.s.isSuccess).toBe(true))
    await act(() =>
      result.current.m.create.mutateAsync({ data: { occurred_on: '2026-07-02', type: 'in', category: 'zakat', amount: 2500 } }),
    )
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Transaksi kas dicatat'))
    await waitFor(() => expect(lists).toBeGreaterThan(1))
    await waitFor(() => expect(sums).toBeGreaterThan(1))
    expect(client.getQueryState(getListCashTransactionsQueryKey())?.dataUpdateCount).toBeGreaterThan(1)
  })

  it('galat 409 (transaksi sumber donasi): toast memakai ApiError.detail', async () => {
    server.use(
      http.patch('/api/v1/masjid/cash/transactions/t1', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Invalid state', status: 409, code: 'INVALID_STATE', detail: 'Transaksi ini berasal dari donasi d1; ubah melalui donasi tersebut' },
          { status: 409 },
        ),
      ),
      http.delete('/api/v1/masjid/cash/transactions/t1', () => HttpResponse.json({ title: 'x', status: 500 }, { status: 500 })),
    )
    const { result } = renderHookWithProviders(() => useCashMutations())
    await act(async () => {
      await result.current.update.mutateAsync({ id: 't1', data: { amount: 1 } }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Transaksi ini berasal dari donasi d1; ubah melalui donasi tersebut')
    await act(async () => {
      await result.current.remove.mutateAsync({ id: 't1' }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenLastCalledWith('Terjadi kesalahan')
  })
})
