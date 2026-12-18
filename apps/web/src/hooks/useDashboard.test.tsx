import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { getGetDashboardQueryKey } from '@/lib/api-generated/dashboard/dashboard'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { useDashboard } from './useDashboard'

describe('useDashboard', () => {
  it('memakai kunci Orval dan tidak mengarang blok yang tidak ada', async () => {
    server.use(http.get('/api/v1/dashboard', () => HttpResponse.json({ data: { letters_in_new: 0, my_pending_dispositions: 2 } })))
    const { result, client } = renderHookWithProviders(() => useDashboard())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const d = result.current.data?.data
    expect(d?.letters_in_new).toBe(0)
    expect(d?.my_pending_dispositions).toBe(2)
    expect(d && 'cash_balance' in d).toBe(false)
    expect(d && 'recent_activity' in d).toBe(false)
    expect(client.getQueryData(getGetDashboardQueryKey())).toBeDefined()
  })

  it('refetch saat jendela kembali fokus', async () => {
    server.use(http.get('/api/v1/dashboard', () => HttpResponse.json({ data: {} })))
    const { result, client } = renderHookWithProviders(() => useDashboard())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryCache().getAll()[0].observers[0].options.refetchOnWindowFocus).toBe(true)
  })

  it('jalur galat: 403', async () => {
    server.use(http.get('/api/v1/dashboard', () => HttpResponse.json({ type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN' }, { status: 403 })))
    const { result } = renderHookWithProviders(() => useDashboard())
    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})
