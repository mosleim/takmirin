import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getGetLetterInQueryKey,
  getListDispositionsQueryKey,
  getListLettersInQueryKey,
  getListMyDispositionsQueryKey,
} from '@/lib/api-generated/lettersin/lettersin'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import {
  useCreateDisposition,
  useDispositions,
  useMyDispositions,
  useUpdateDispositionStatus,
} from './useDispositions'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const disposition = {
  id: 'd-1',
  letter_in_id: 'l-1',
  letter_subject: 'Undangan',
  from_user_id: 'u-1',
  from_user_name: 'Sekretaris',
  to_user_id: 'u-2',
  to_user_name: 'Anggota',
  instruction: 'Hadir',
  priority: 'biasa',
  due_date: null,
  status: 'pending',
  completed_at: null,
  note: null,
  created_at: '2026-03-02T00:00:00Z',
  updated_at: '2026-03-02T00:00:00Z',
}
const list = { data: [disposition], meta: { page: 1, limit: 20, total: 1 } }

beforeEach(() => {
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

describe('useDispositions', () => {
  it('mengambil disposisi per surat dengan kunci Orval; tanpa id tidak memanggil API', async () => {
    server.use(http.get('/api/v1/letters-in/l-1/dispositions', () => HttpResponse.json(list)))
    const { result, client } = renderHookWithProviders(() => useDispositions('l-1'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryData(getListDispositionsQueryKey('l-1'))).toBeDefined()
    expect(renderHookWithProviders(() => useDispositions(undefined)).result.current.fetchStatus).toBe('idle')
  })

  it('jalur galat: 404 menjadi error query', async () => {
    server.use(
      http.get('/api/v1/letters-in/x/dispositions', () =>
        HttpResponse.json({ code: 'NOT_FOUND', detail: 'Surat tidak ditemukan' }, { status: 404 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useDispositions('x'))
    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})

describe('useMyDispositions', () => {
  it('menerjemahkan filter status ke query string', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/dispositions/mine', ({ request }) => {
        seen = new URL(request.url).search
        return HttpResponse.json(list)
      }),
    )
    const params = { status: 'pending', q: '' } as const
    const { result, client } = renderHookWithProviders(() => useMyDispositions(params))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(seen).toBe('?status=pending')
    expect(client.getQueryData(getListMyDispositionsQueryKey(params))).toBeDefined()
  })
})

describe('mutasi disposisi', () => {
  it('create: invalidasi disposisi surat, detail, daftar, dan milik saya', async () => {
    server.use(
      http.post('/api/v1/letters-in/l-1/dispositions', () => HttpResponse.json({ data: disposition }, { status: 201 })),
    )
    const { result, client } = renderHookWithProviders(() => useCreateDisposition())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() =>
      result.current.mutateAsync({
        id: 'l-1',
        data: { to_user_id: 'u-2', instruction: 'Hadir', priority: 'biasa' },
      }),
    )
    expect(spy).toHaveBeenCalledWith({ queryKey: getListDispositionsQueryKey('l-1') })
    expect(spy).toHaveBeenCalledWith({ queryKey: getGetLetterInQueryKey('l-1') })
    expect(spy).toHaveBeenCalledWith({ queryKey: getListLettersInQueryKey() })
    expect(spy).toHaveBeenCalledWith({ queryKey: getListMyDispositionsQueryKey() })
    expect(toast.success).toHaveBeenCalledWith('Disposisi dikirim')
  })

  it('create gagal 422: toast detail', async () => {
    server.use(
      http.post('/api/v1/letters-in/l-1/dispositions', () =>
        HttpResponse.json({ code: 'VALIDATION_ERROR', detail: 'Penerima tidak ditemukan' }, { status: 422 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useCreateDisposition())
    await act(async () => {
      result.current.mutate({ id: 'l-1', data: { to_user_id: 'x', instruction: 'a', priority: 'biasa' } })
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Penerima tidak ditemukan'))
  })

  it('updateStatus: invalidasi memakai letter_in_id dari respons', async () => {
    server.use(
      http.patch('/api/v1/dispositions/d-1', () =>
        HttpResponse.json({ data: { ...disposition, status: 'dibaca' } }),
      ),
    )
    const { result, client } = renderHookWithProviders(() => useUpdateDispositionStatus())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ id: 'd-1', data: { status: 'dibaca' } }))
    expect(spy).toHaveBeenCalledWith({ queryKey: getListDispositionsQueryKey('l-1') })
    expect(spy).toHaveBeenCalledWith({ queryKey: getListMyDispositionsQueryKey() })
    expect(toast.success).toHaveBeenCalledWith('Status disposisi diubah')
  })

  it('updateStatus gagal 409: toast detail', async () => {
    server.use(
      http.patch('/api/v1/dispositions/d-1', () =>
        HttpResponse.json({ code: 'INVALID_STATE', detail: 'Status tidak dapat diubah' }, { status: 409 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useUpdateDispositionStatus())
    await act(async () => {
      result.current.mutate({ id: 'd-1', data: { status: 'selesai' } })
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Status tidak dapat diubah'))
  })
})
