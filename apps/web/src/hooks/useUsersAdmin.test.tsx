import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { useUserMutations, useUsersAdmin } from './useUsersAdmin'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

describe('useUsersAdmin / useUserMutations', () => {
  it('menerjemahkan filter ke query string dan menginvalidasi daftar setelah mutasi', async () => {
    let listCalls = 0
    let url = ''
    server.use(
      http.get('/api/v1/users', ({ request }) => {
        listCalls++
        url = request.url
        return HttpResponse.json({ data: [], meta: { page: 1, limit: 20, total: 0 } })
      }),
      http.post('/api/v1/users', () => HttpResponse.json({ data: { id: 'u1' } }, { status: 201 })),
    )
    const { result } = renderHookWithProviders(() => ({
      l: useUsersAdmin({ role: 'anggota', q: 'bud' }),
      m: useUserMutations(),
    }))
    await waitFor(() => expect(result.current.l.isSuccess).toBe(true))
    expect(new URL(url).searchParams.get('role')).toBe('anggota')
    expect(new URL(url).searchParams.get('q')).toBe('bud')
    await act(() =>
      result.current.m.create.mutateAsync({
        data: { email: 'a@b.test', full_name: 'A', role: 'anggota', password: 'Rahasia1234' },
      }),
    )
    await waitFor(() => expect(listCalls).toBe(2))
    expect(toast.success).toHaveBeenCalledWith('Pengguna dibuat')
  })

  it('reset sandi mengembalikan sandi sementara tanpa toast sukses; galat -> toast detail', async () => {
    server.use(
      http.post('/api/v1/users/u1/reset-password', () =>
        HttpResponse.json({ data: { temporary_password: 'Tmp-12345' } }),
      ),
      http.post('/api/v1/users/u2/reset-password', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Not Found', status: 404, code: 'NOT_FOUND', detail: 'Pengguna tidak ditemukan' },
          { status: 404 },
        ),
      ),
    )
    const { result } = renderHookWithProviders(() => useUserMutations())
    let res: { data: { temporary_password: string } } | undefined
    await act(async () => {
      res = await result.current.resetPassword.mutateAsync({ id: 'u1' })
    })
    expect(res?.data.temporary_password).toBe('Tmp-12345')
    expect(toast.success).not.toHaveBeenCalled()
    await act(async () => {
      await result.current.resetPassword.mutateAsync({ id: 'u2' }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Pengguna tidak ditemukan')
  })
})
