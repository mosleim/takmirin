import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { NOTIFICATIONS_REFETCH_MS, useNotificationActions, useNotifications, useUnreadNotificationCount } from './useNotifications'

const list = (total: number) => ({ data: [], meta: { page: 1, limit: 20, total } })

describe('useNotifications', () => {
  it('menerjemahkan unread_only ke query string', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/notifications', ({ request }) => {
        url = request.url
        return HttpResponse.json(list(3))
      }),
    )
    const { result } = renderHookWithProviders(() => useNotifications({ unread_only: true }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(new URL(url).searchParams.get('unread_only')).toBe('true')
  })

  it('polling tiap 60 detik', async () => {
    expect(NOTIFICATIONS_REFETCH_MS).toBe(60_000)
    server.use(http.get('/api/v1/notifications', () => HttpResponse.json(list(1))))
    const { result, client } = renderHookWithProviders(() => useNotifications())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryCache().getAll()[0].observers[0].options.refetchInterval).toBe(60_000)
  })

  it('refetch saat jendela kembali fokus', async () => {
    let calls = 0
    server.use(
      http.get('/api/v1/notifications', () => {
        calls += 1
        return HttpResponse.json(list(calls))
      }),
    )
    const { result, client } = renderHookWithProviders(() => useNotifications())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryCache().getAll()[0].observers[0].options.refetchOnWindowFocus).toBe(true)
  })

  it('jumlah belum dibaca diambil dari meta.total', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/notifications', ({ request }) => {
        url = request.url
        return HttpResponse.json(list(7))
      }),
    )
    const { result } = renderHookWithProviders(() => useUnreadNotificationCount())
    await waitFor(() => expect(result.current.count).toBe(7))
    expect(new URL(url).searchParams.get('limit')).toBe('1')
  })

  it('tandai dibaca / semua dibaca: daftar di-refetch', async () => {
    let calls = 0
    const reads: string[] = []
    server.use(
      http.get('/api/v1/notifications', () => {
        calls += 1
        return HttpResponse.json(list(calls))
      }),
      http.post('/api/v1/notifications/n1/read', () => {
        reads.push('n1')
        return HttpResponse.json({ data: { id: 'n1' } })
      }),
      http.post('/api/v1/notifications/read-all', () => {
        reads.push('all')
        return HttpResponse.json({ data: { updated: 2 } })
      }),
    )
    const { result } = renderHookWithProviders(() => ({ n: useNotifications({ unread_only: true }), a: useNotificationActions() }))
    await waitFor(() => expect(result.current.n.isSuccess).toBe(true))
    await act(() => result.current.a.markRead.mutateAsync({ id: 'n1' }))
    await waitFor(() => expect(calls).toBe(2))
    await act(() => result.current.a.markAllRead.mutateAsync())
    await waitFor(() => expect(calls).toBe(3))
    expect(reads).toEqual(['n1', 'all'])
  })
})
