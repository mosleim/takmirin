import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { getListSchedulesQueryKey } from '@/lib/api-generated/schedule/schedule'
import { useSchedule, useScheduleMutations, useScheduleRecap, useSchedules } from './useSchedules'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

const list = { data: [], meta: { page: 1, limit: 20, total: 0 } }
const range = { from: '2026-03-01', to: '2026-03-31' }

describe('useSchedules & turunannya', () => {
  it('menerjemahkan parameter rentang/filter ke query string', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/masjid/schedules', ({ request }) => {
        url = request.url
        return HttpResponse.json(list)
      }),
    )
    const { result } = renderHookWithProviders(() => useSchedules({ ...range, kind: 'imam', member_id: 'm1' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const q = new URL(url).searchParams
    expect(q.get('from')).toBe('2026-03-01')
    expect(q.get('to')).toBe('2026-03-31')
    expect(q.get('kind')).toBe('imam')
    expect(q.get('member_id')).toBe('m1')
  })

  it('tanpa from/to tidak memanggil API', () => {
    const { result } = renderHookWithProviders(() => useSchedules({} as never))
    expect(result.current.fetchStatus).toBe('idle')
  })

  it('rekap memakai parameter month dan idle tanpa bulan', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/masjid/schedules/recap', ({ request }) => {
        url = request.url
        return HttpResponse.json({ data: { month: '2026-03', items: [] } })
      }),
    )
    const idle = renderHookWithProviders(() => useScheduleRecap(undefined))
    expect(idle.result.current.fetchStatus).toBe('idle')
    const { result } = renderHookWithProviders(() => useScheduleRecap('2026-03'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(new URL(url).searchParams.get('month')).toBe('2026-03')
  })

  it('detail idle tanpa id', () => {
    const { result } = renderHookWithProviders(() => useSchedule(undefined))
    expect(result.current.fetchStatus).toBe('idle')
  })

  it('membuat jadwal: invalidasi daftar + toast sukses', async () => {
    server.use(
      http.get('/api/v1/masjid/schedules', () => HttpResponse.json(list)),
      http.post('/api/v1/masjid/schedules', () => HttpResponse.json({ data: { id: 's1' } }, { status: 201 })),
    )
    const { result, client } = renderHookWithProviders(() => ({ list: useSchedules(range), m: useScheduleMutations() }))
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    expect(client.getQueryState(getListSchedulesQueryKey(range))?.isInvalidated).toBe(false)
    await act(() =>
      result.current.m.create.mutateAsync({
        data: { starts_at: '2026-03-02T12:00:00+07:00', ends_at: '2026-03-02T12:30:00+07:00', kind: 'imam', prayer: 'dzuhur', assignee_name: 'A' },
      }),
    )
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Jadwal dibuat'))
    await waitFor(() => expect(client.getQueryState(getListSchedulesQueryKey(range))?.dataUpdateCount).toBeGreaterThan(1))
  })

  it('tukar petugas: mengirim body ke /swap dan toast sukses', async () => {
    let body: unknown
    server.use(
      http.post('/api/v1/masjid/schedules/s1/swap', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: { id: 's1' } })
      }),
    )
    const { result } = renderHookWithProviders(() => useScheduleMutations())
    await act(() => result.current.swap.mutateAsync({ id: 's1', data: { new_member_id: 'm2', reason: 'sakit' } }))
    expect(body).toEqual({ new_member_id: 'm2', reason: 'sakit' })
    expect(toast.success).toHaveBeenCalledWith('Petugas diganti')
  })

  it('bentrok 409: toast memakai ApiError.detail', async () => {
    server.use(
      http.post('/api/v1/masjid/schedules', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Schedule conflict',
            status: 409,
            code: 'SCHEDULE_CONFLICT',
            detail: 'Slot Imam Dzuhur sudah diisi oleh Ahmad',
            errors: [{ field: 'conflict_schedule_id', message: 'abc' }],
          },
          { status: 409 },
        ),
      ),
    )
    const { result } = renderHookWithProviders(() => useScheduleMutations())
    await act(async () => {
      await result.current.create
        .mutateAsync({
          data: { starts_at: '2026-03-02T12:00:00+07:00', ends_at: '2026-03-02T12:30:00+07:00', kind: 'imam', prayer: 'dzuhur', assignee_name: 'A' },
        })
        .catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Slot Imam Dzuhur sudah diisi oleh Ahmad')
  })
})
