import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getGetLetterInQueryKey,
  getListLettersInQueryKey,
} from '@/lib/api-generated/lettersin/lettersin'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import {
  useAddLetterInAttachment,
  useCreateLetterIn,
  useDeleteLetterIn,
  useLetterIn,
  useLettersInList,
  useRemoveLetterInAttachment,
  useSetLetterInStatus,
  useUpdateLetterIn,
} from './useLettersIn'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const letter = {
  id: 'l-1',
  agenda_no: 'SM-2026-0001',
  letter_number: null,
  sender: 'Dinas',
  subject: 'Undangan',
  letter_date: '2026-03-01',
  received_date: '2026-03-02',
  category: 'undangan',
  summary: null,
  status: 'baru',
  attachments: [],
  created_by: null,
  created_at: '2026-03-02T00:00:00Z',
  updated_at: '2026-03-02T00:00:00Z',
}

beforeEach(() => {
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

describe('useLettersInList', () => {
  it('menerjemahkan parameter ke query string (kosong dibuang) dan memakai kunci query Orval', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/letters-in', ({ request }) => {
        seen = new URL(request.url).search
        return HttpResponse.json({ data: [letter], meta: { page: 1, limit: 20, total: 1 } })
      }),
    )
    const params = { page: 2, q: '', status: 'baru', sort: '-received_date' } as const
    const { result, client } = renderHookWithProviders(() => useLettersInList(params))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const sp = new URLSearchParams(seen)
    expect(sp.get('page')).toBe('2')
    expect(sp.get('status')).toBe('baru')
    expect(sp.get('sort')).toBe('-received_date')
    expect(sp.has('q')).toBe(false)
    expect(client.getQueryData(getListLettersInQueryKey(params))).toBeDefined()
  })

  it('jalur galat: 403 menjadi error query', async () => {
    server.use(
      http.get('/api/v1/letters-in', () =>
        HttpResponse.json({ code: 'FORBIDDEN', detail: 'Tidak boleh' }, { status: 403 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useLettersInList())
    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})

describe('useLetterIn', () => {
  it('mengambil detail; tanpa id tidak memanggil API', async () => {
    server.use(http.get('/api/v1/letters-in/l-1', () => HttpResponse.json({ data: letter })))
    const { result, client } = renderHookWithProviders(() => useLetterIn('l-1'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryData(getGetLetterInQueryKey('l-1'))).toBeDefined()
    const none = renderHookWithProviders(() => useLetterIn(undefined))
    expect(none.result.current.fetchStatus).toBe('idle')
  })
})

describe('mutasi surat', () => {
  it('create: invalidasi daftar + toast sukses', async () => {
    server.use(http.post('/api/v1/letters-in', () => HttpResponse.json({ data: letter }, { status: 201 })))
    const { result, client } = renderHookWithProviders(() => useCreateLetterIn())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() =>
      result.current.mutateAsync({
        data: {
          sender: 'Dinas',
          subject: 'Undangan',
          letter_date: '2026-03-01',
          received_date: '2026-03-02',
          category: 'undangan',
        },
      }),
    )
    expect(spy).toHaveBeenCalledWith({ queryKey: getListLettersInQueryKey() })
    expect(toast.success).toHaveBeenCalledWith('Surat masuk dicatat')
  })

  it('create gagal 422: toast memakai ApiError.detail', async () => {
    server.use(
      http.post('/api/v1/letters-in', () =>
        HttpResponse.json({ code: 'VALIDATION_ERROR', detail: 'Data tidak valid' }, { status: 422 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useCreateLetterIn())
    await act(async () => {
      result.current.mutate({
        data: { sender: 's', subject: 's', letter_date: '2026-03-01', received_date: '2026-03-02', category: 'lainnya' },
      })
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Data tidak valid'))
  })

  it('update & setStatus: invalidasi daftar + detail surat', async () => {
    server.use(
      http.patch('/api/v1/letters-in/l-1', () => HttpResponse.json({ data: letter })),
      http.patch('/api/v1/letters-in/l-1/status', () => HttpResponse.json({ data: { ...letter, status: 'diproses' } })),
    )
    const upd = renderHookWithProviders(() => useUpdateLetterIn())
    const spy1 = vi.spyOn(upd.client, 'invalidateQueries')
    await act(() => upd.result.current.mutateAsync({ id: 'l-1', data: { subject: 'Baru' } }))
    expect(spy1).toHaveBeenCalledWith({ queryKey: getListLettersInQueryKey() })
    expect(spy1).toHaveBeenCalledWith({ queryKey: getGetLetterInQueryKey('l-1') })

    const st = renderHookWithProviders(() => useSetLetterInStatus())
    const spy2 = vi.spyOn(st.client, 'invalidateQueries')
    await act(() => st.result.current.mutateAsync({ id: 'l-1', data: { status: 'diproses' } }))
    expect(spy2).toHaveBeenCalledWith({ queryKey: getGetLetterInQueryKey('l-1') })
    expect(toast.success).toHaveBeenCalledWith('Status surat diubah')
  })

  it('setStatus gagal 409: toast detail', async () => {
    server.use(
      http.patch('/api/v1/letters-in/l-1/status', () =>
        HttpResponse.json({ code: 'INVALID_STATE', detail: 'Status tidak dapat diubah' }, { status: 409 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useSetLetterInStatus())
    await act(async () => {
      result.current.mutate({ id: 'l-1', data: { status: 'arsip' } })
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Status tidak dapat diubah'))
  })

  it('delete: invalidasi daftar dan membuang cache detail', async () => {
    server.use(http.delete('/api/v1/letters-in/l-1', () => new HttpResponse(null, { status: 204 })))
    const { result, client } = renderHookWithProviders(() => useDeleteLetterIn())
    client.setQueryData(getGetLetterInQueryKey('l-1'), { data: letter })
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ id: 'l-1' }))
    expect(spy).toHaveBeenCalledWith({ queryKey: getListLettersInQueryKey() })
    expect(client.getQueryData(getGetLetterInQueryKey('l-1'))).toBeUndefined()
    expect(toast.success).toHaveBeenCalledWith('Surat masuk dihapus')
  })

  it('lampiran tambah/hapus: kirim multipart, invalidasi detail', async () => {
    let contentType = ''
    server.use(
      http.post('/api/v1/letters-in/l-1/attachments', ({ request }) => {
        contentType = request.headers.get('content-type') ?? ''
        return HttpResponse.json({ data: letter }, { status: 201 })
      }),
      http.delete('/api/v1/letters-in/l-1/attachments/f-1', () => new HttpResponse(null, { status: 204 })),
    )
    const add = renderHookWithProviders(() => useAddLetterInAttachment())
    const spy = vi.spyOn(add.client, 'invalidateQueries')
    const form = new FormData()
    form.append('file', new Blob(['%PDF'], { type: 'application/pdf' }), 'a.pdf')
    await act(() =>
      add.result.current.mutateAsync({ id: 'l-1', data: form as unknown as { file: Blob } }),
    )
    expect(contentType).toContain('multipart/form-data')
    expect(spy).toHaveBeenCalledWith({ queryKey: getGetLetterInQueryKey('l-1') })

    const rm = renderHookWithProviders(() => useRemoveLetterInAttachment())
    const spy2 = vi.spyOn(rm.client, 'invalidateQueries')
    await act(() => rm.result.current.mutateAsync({ id: 'l-1', fileId: 'f-1' }))
    expect(spy2).toHaveBeenCalledWith({ queryKey: getGetLetterInQueryKey('l-1') })
    expect(toast.success).toHaveBeenCalledWith('Lampiran dihapus')
  })
})
