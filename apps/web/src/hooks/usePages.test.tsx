import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { getListPagesQueryKey } from '@/lib/api-generated/site/site'
import { usePageMutations, usePages } from './usePages'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

const list = { data: [], meta: { page: 1, limit: 20, total: 0 } }

describe('usePages / usePageMutations', () => {
  it('menerjemahkan parameter ke query string', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/pages', ({ request }) => {
        url = request.url
        return HttpResponse.json(list)
      }),
    )
    const { result } = renderHookWithProviders(() => usePages({ q: 'abc', page: 2 }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(new URL(url).searchParams.get('q')).toBe('abc')
    expect(new URL(url).searchParams.get('page')).toBe('2')
  })

  it('membuat halaman: invalidasi daftar + toast sukses', async () => {
    server.use(
      http.get('/api/v1/pages', () => HttpResponse.json(list)),
      http.post('/api/v1/pages', () => HttpResponse.json({ data: { id: 'p1' } }, { status: 201 })),
    )
    const { result, client } = renderHookWithProviders(() => ({ list: usePages(), m: usePageMutations() }))
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    expect(client.getQueryState(getListPagesQueryKey())?.isInvalidated).toBe(false)
    await act(() =>
      result.current.m.create.mutateAsync({ data: { slug: 'tentang', title: 'Tentang', content_md: '' } }),
    )
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Halaman dibuat'))
    await waitFor(() => expect(client.getQueryState(getListPagesQueryKey())?.dataUpdateCount).toBeGreaterThan(1))
  })

  it('galat 409: toast memakai ApiError.detail', async () => {
    server.use(
      http.post('/api/v1/pages', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Conflict', status: 409, code: 'CONFLICT', detail: 'Slug sudah dipakai' },
          { status: 409 },
        ),
      ),
    )
    const { result } = renderHookWithProviders(() => usePageMutations())
    await act(async () => {
      await result.current.create
        .mutateAsync({ data: { slug: 'tentang', title: 'T', content_md: '' } })
        .catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Slug sudah dipakai')
  })
})
