import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { getGetKajianQueryKey } from '@/lib/api-generated/kajian/kajian'
import { useKajian, useKajianList, useKajianMutations } from './useKajian'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

const list = { data: [], meta: { page: 1, limit: 20, total: 0 } }

describe('useKajian', () => {
  it('menerjemahkan filter ke query string', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/masjid/kajian', ({ request }) => {
        url = request.url
        return HttpResponse.json(list)
      }),
    )
    const { result } = renderHookWithProviders(() => useKajianList({ status: 'done', q: 'fikih', from: '2026-01-01' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const q = new URL(url).searchParams
    expect(q.get('status')).toBe('done')
    expect(q.get('q')).toBe('fikih')
    expect(q.get('from')).toBe('2026-01-01')
  })

  it('detail idle tanpa id', () => {
    const { result } = renderHookWithProviders(() => useKajian(undefined))
    expect(result.current.fetchStatus).toBe('idle')
  })

  it('mencatat kehadiran: invalidasi detail + toast sukses', async () => {
    server.use(
      http.get('/api/v1/masjid/kajian/k1', () => HttpResponse.json({ data: { id: 'k1', materials: [] } })),
      http.put('/api/v1/masjid/kajian/k1/attendance', () => HttpResponse.json({ data: { id: 'k1', status: 'done' } })),
    )
    const { result, client } = renderHookWithProviders(() => ({ d: useKajian('k1'), m: useKajianMutations() }))
    await waitFor(() => expect(result.current.d.isSuccess).toBe(true))
    await act(() => result.current.m.setAttendance.mutateAsync({ id: 'k1', data: { attendance_count: 30 } }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Kehadiran dicatat'))
    await waitFor(() => expect(client.getQueryState(getGetKajianQueryKey('k1'))?.dataUpdateCount).toBeGreaterThan(1))
  })

  it('unggah poster & tambah materi mengirim multipart', async () => {
    const seen: string[] = []
    server.use(
      http.put('/api/v1/masjid/kajian/k1/poster', async ({ request }) => {
        seen.push(`poster:${request.headers.get('content-type')?.split(';')[0]}`)
        return HttpResponse.json({ data: { id: 'k1' } })
      }),
      http.post('/api/v1/masjid/kajian/k1/materials', async ({ request }) => {
        seen.push(`materi:${request.headers.get('content-type')?.split(';')[0]}`)
        return HttpResponse.json({ data: { id: 'k1' } }, { status: 201 })
      }),
    )
    const { result } = renderHookWithProviders(() => useKajianMutations())
    const file = new File(['x'], 'p.png', { type: 'image/png' })
    await act(() => result.current.uploadPoster.mutateAsync({ id: 'k1', data: { file } }))
    await act(() => result.current.addMaterial.mutateAsync({ id: 'k1', data: { file, title: 'Slide' } }))
    expect(seen).toEqual(['poster:multipart/form-data', 'materi:multipart/form-data'])
  })

  it('galat 409 kehadiran: toast memakai ApiError.detail', async () => {
    server.use(
      http.put('/api/v1/masjid/kajian/k1/attendance', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Invalid state', status: 409, code: 'INVALID_STATE', detail: 'Kehadiran baru dapat dicatat setelah kajian dimulai' },
          { status: 409 },
        ),
      ),
    )
    const { result } = renderHookWithProviders(() => useKajianMutations())
    await act(async () => {
      await result.current.setAttendance.mutateAsync({ id: 'k1', data: { attendance_count: 1 } }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Kehadiran baru dapat dicatat setelah kajian dimulai')
  })
})
