import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getGetMeQueryKey } from '@/lib/api-generated/auth/auth'
import { meFor, server } from '@/test/server'
import { renderHookWithProviders } from '@/test/render'
import { useLogin, useLogout } from './useAuth'

const navigate = vi.fn()
vi.mock('react-router', async (orig) => ({
  ...(await orig<typeof import('react-router')>()),
  useNavigate: () => navigate,
}))

afterEach(() => {
  navigate.mockReset()
  vi.unstubAllGlobals()
})

describe('useLogin', () => {
  it('sukses: respons login mengisi cache getMe', async () => {
    server.use(http.post('/api/v1/auth/login', () => HttpResponse.json(meFor('super_admin'))))
    document.cookie = 'csrf_token=t; path=/'
    const { result, client } = renderHookWithProviders(() => useLogin())
    await act(() =>
      result.current.mutateAsync({ data: { email: 'admin@alhikmah.test', password: 'x' } }),
    )
    expect(client.getQueryData(getGetMeQueryKey())).toEqual(meFor('super_admin'))
  })
})

describe('useLogout', () => {
  it('membersihkan query cache + Cache Storage lalu ke /login', async () => {
    server.use(http.post('/api/v1/auth/logout', () => new HttpResponse(null, { status: 204 })))
    document.cookie = 'csrf_token=t; path=/'
    const del = vi.fn().mockResolvedValue(true)
    vi.stubGlobal('caches', {
      keys: vi.fn().mockResolvedValue(['static-assets', 'api-public']),
      delete: del,
    })
    const { result, client } = renderHookWithProviders(() => useLogout())
    client.setQueryData(['data-sensitif'], { a: 1 })
    await act(async () => {
      result.current.mutate()
    })
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/login', { replace: true }))
    expect(del).toHaveBeenCalledWith('static-assets')
    expect(del).toHaveBeenCalledWith('api-public')
    expect(client.getQueryData(['data-sensitif'])).toBeUndefined()
  })
})
