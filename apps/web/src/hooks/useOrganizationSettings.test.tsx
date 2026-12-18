import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { meFor, server } from '@/test/server'
import { renderHookWithProviders } from '@/test/render'
import { useMe } from './useMe'
import {
  useOrganizationSettings,
  useToggleModule,
  useUpdateOrganizationSettings,
} from './useOrganizationSettings'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

function setup(modulesAfterSave: string[]) {
  let meCalls = 0
  const settings = (mods: string[]) => ({ data: { timezone: 'Asia/Jakarta', enabled_modules: mods } })
  server.use(
    http.get('/api/v1/auth/me', () => {
      meCalls++
      return HttpResponse.json(meFor('super_admin', ['masjid']))
    }),
    http.get('/api/v1/organization/settings', () => HttpResponse.json(settings(['masjid']))),
    http.patch('/api/v1/organization/settings', () => HttpResponse.json(settings(modulesAfterSave))),
    http.put('/api/v1/organization/modules/masjid', () => HttpResponse.json({ data: { key: 'masjid', enabled: false } })),
    http.get('/api/v1/organization/modules', () => HttpResponse.json({ data: [], meta: { page: 1, limit: 20, total: 0 } })),
  )
  return () => meCalls
}

describe('useOrganizationSettings', () => {
  it('simpan pengaturan dengan enabled_modules berubah menginvalidasi getMe', async () => {
    const meCalls = setup([])
    const { result } = renderHookWithProviders(() => ({
      me: useMe(),
      s: useOrganizationSettings(),
      u: useUpdateOrganizationSettings(),
    }))
    await waitFor(() => expect(result.current.me.isSuccess && result.current.s.isSuccess).toBe(true))
    expect(meCalls()).toBe(1)
    await act(() => result.current.u.mutateAsync({ data: { timezone: 'Asia/Jakarta' } }))
    await waitFor(() => expect(meCalls()).toBe(2))
    expect(toast.success).toHaveBeenCalledWith('Pengaturan disimpan')
  })

  it('simpan tanpa perubahan enabled_modules tidak memanggil getMe lagi', async () => {
    const meCalls = setup(['masjid'])
    const { result } = renderHookWithProviders(() => ({
      me: useMe(),
      s: useOrganizationSettings(),
      u: useUpdateOrganizationSettings(),
    }))
    await waitFor(() => expect(result.current.me.isSuccess && result.current.s.isSuccess).toBe(true))
    await act(() => result.current.u.mutateAsync({ data: { timezone: 'Asia/Jakarta' } }))
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(meCalls()).toBe(1)
  })

  it('useToggleModule menginvalidasi getMe', async () => {
    const meCalls = setup([])
    const { result } = renderHookWithProviders(() => ({ me: useMe(), t: useToggleModule() }))
    await waitFor(() => expect(result.current.me.isSuccess).toBe(true))
    await act(() => result.current.t.mutateAsync({ key: 'masjid', data: { enabled: false } }))
    await waitFor(() => expect(meCalls()).toBe(2))
  })

  it('galat: toast memakai detail', async () => {
    server.use(
      http.patch('/api/v1/organization/settings', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Unprocessable', status: 422, code: 'VALIDATION_ERROR', detail: 'Zona waktu tidak dikenal' },
          { status: 422 },
        ),
      ),
    )
    const { result } = renderHookWithProviders(() => useUpdateOrganizationSettings())
    await act(async () => {
      await result.current.mutateAsync({ data: { timezone: 'x' } }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Zona waktu tidak dikenal')
  })
})
