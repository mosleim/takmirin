import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getListDocumentsQueryKey } from '@/lib/api-generated/documents/documents'
import {
  getGetLetterOutQueryKey,
  getListLettersOutQueryKey,
} from '@/lib/api-generated/lettersout/lettersout'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import {
  useApproveLetterOut,
  useCreateLetterOut,
  useDeleteLetterOut,
  useLetterOut,
  useLettersOutList,
  useRejectLetterOut,
  useSubmitLetterOut,
  useUpdateLetterOut,
  useVoidLetterOut,
} from './useLettersOut'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const letter = {
  id: 'lo-1',
  template_id: null,
  code: 'UM',
  recipient: 'Bapak Fulan',
  subject: 'Undangan',
  body_html: '<p>Isi</p>',
  letter_date: '2026-12-18',
  status: 'draft',
  review_note: null,
  signer_ids: [],
  number_seq: null,
  number_text: null,
  document_id: null,
  created_by: null,
  submitted_at: null,
  approved_at: null,
  published_at: null,
  voided_at: null,
  void_reason: null,
  created_at: '2026-12-18T00:00:00Z',
  updated_at: '2026-12-18T00:00:00Z',
}

beforeEach(() => {
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

describe('useLettersOutList', () => {
  it('menerjemahkan parameter ke query string (kosong dibuang) dan memakai kunci query Orval', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/letters-out', ({ request }) => {
        seen = new URL(request.url).search
        return HttpResponse.json({ data: [letter], meta: { page: 1, limit: 20, total: 1 } })
      }),
    )
    const params = { page: 2, q: '', status: 'review', code: 'UM', sort: '-letter_date' } as const
    const { result, client } = renderHookWithProviders(() => useLettersOutList(params))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const sp = new URLSearchParams(seen)
    expect(sp.get('page')).toBe('2')
    expect(sp.get('status')).toBe('review')
    expect(sp.get('code')).toBe('UM')
    expect(sp.get('sort')).toBe('-letter_date')
    expect(sp.has('q')).toBe(false)
    expect(client.getQueryData(getListLettersOutQueryKey(params))).toBeDefined()
  })

  it('jalur galat: 403 menjadi error query', async () => {
    server.use(
      http.get('/api/v1/letters-out', () =>
        HttpResponse.json({ code: 'FORBIDDEN', detail: 'Tidak boleh' }, { status: 403 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useLettersOutList())
    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})

describe('useLetterOut', () => {
  it('mengambil detail; tanpa id tidak memanggil API', async () => {
    server.use(http.get('/api/v1/letters-out/lo-1', () => HttpResponse.json({ data: letter })))
    const { result, client } = renderHookWithProviders(() => useLetterOut('lo-1'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryData(getGetLetterOutQueryKey('lo-1'))).toBeDefined()
    const none = renderHookWithProviders(() => useLetterOut(undefined))
    expect(none.result.current.fetchStatus).toBe('idle')
  })
})

describe('mutasi surat keluar', () => {
  it('create: invalidasi daftar + toast sukses', async () => {
    server.use(http.post('/api/v1/letters-out', () => HttpResponse.json({ data: letter }, { status: 201 })))
    const { result, client } = renderHookWithProviders(() => useCreateLetterOut())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() =>
      result.current.mutateAsync({
        data: { code: 'UM', recipient: 'R', subject: 'S', body_html: '<p>x</p>', letter_date: '2026-12-18' },
      }),
    )
    expect(spy).toHaveBeenCalledWith({ queryKey: getListLettersOutQueryKey() })
    expect(toast.success).toHaveBeenCalledWith('Draf surat keluar dibuat')
  })

  it('create gagal 422: toast memakai ApiError.detail', async () => {
    server.use(
      http.post('/api/v1/letters-out', () =>
        HttpResponse.json({ code: 'VALIDATION_ERROR', detail: 'Kode surat tidak valid' }, { status: 422 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useCreateLetterOut())
    await act(async () => {
      result.current.mutate({
        data: { code: 'um', recipient: 'R', subject: 'S', body_html: '', letter_date: '2026-12-18' },
      })
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Kode surat tidak valid'))
  })

  it('update & submit: invalidasi daftar + detail', async () => {
    server.use(
      http.patch('/api/v1/letters-out/lo-1', () => HttpResponse.json({ data: letter })),
      http.post('/api/v1/letters-out/lo-1/submit', () => HttpResponse.json({ data: { ...letter, status: 'review' } })),
    )
    const upd = renderHookWithProviders(() => useUpdateLetterOut())
    const spy1 = vi.spyOn(upd.client, 'invalidateQueries')
    await act(() => upd.result.current.mutateAsync({ id: 'lo-1', data: { subject: 'Baru' } }))
    expect(spy1).toHaveBeenCalledWith({ queryKey: getListLettersOutQueryKey() })
    expect(spy1).toHaveBeenCalledWith({ queryKey: getGetLetterOutQueryKey('lo-1') })

    const sub = renderHookWithProviders(() => useSubmitLetterOut())
    const spy2 = vi.spyOn(sub.client, 'invalidateQueries')
    await act(() => sub.result.current.mutateAsync({ id: 'lo-1' }))
    expect(spy2).toHaveBeenCalledWith({ queryKey: getGetLetterOutQueryKey('lo-1') })
    expect(toast.success).toHaveBeenCalledWith('Surat diajukan untuk ditelaah')
  })

  it('update gagal 409: toast detail', async () => {
    server.use(
      http.patch('/api/v1/letters-out/lo-1', () =>
        HttpResponse.json({ code: 'INVALID_STATE', detail: 'Surat hanya dapat diubah saat berstatus draft' }, { status: 409 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useUpdateLetterOut())
    await act(async () => {
      result.current.mutate({ id: 'lo-1', data: { subject: 'x' } })
    })
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Surat hanya dapat diubah saat berstatus draft'),
    )
  })

  it('approve & void: invalidasi daftar, detail, dan daftar dokumen', async () => {
    server.use(
      http.post('/api/v1/letters-out/lo-1/approve', () =>
        HttpResponse.json({ data: { ...letter, status: 'signing', number_text: '001/UM/AHK/XII/2026' } }),
      ),
      http.post('/api/v1/letters-out/lo-1/void', () => HttpResponse.json({ data: { ...letter, status: 'void' } })),
    )
    const ap = renderHookWithProviders(() => useApproveLetterOut())
    const spy1 = vi.spyOn(ap.client, 'invalidateQueries')
    await act(() => ap.result.current.mutateAsync({ id: 'lo-1' }))
    expect(spy1).toHaveBeenCalledWith({ queryKey: getListLettersOutQueryKey() })
    expect(spy1).toHaveBeenCalledWith({ queryKey: getGetLetterOutQueryKey('lo-1') })
    expect(spy1).toHaveBeenCalledWith({ queryKey: getListDocumentsQueryKey() })
    expect(toast.success).toHaveBeenCalledWith('Surat disetujui dan diberi nomor')

    const vd = renderHookWithProviders(() => useVoidLetterOut())
    const spy2 = vi.spyOn(vd.client, 'invalidateQueries')
    await act(() => vd.result.current.mutateAsync({ id: 'lo-1', data: { reason: 'Salah' } }))
    expect(spy2).toHaveBeenCalledWith({ queryKey: getListDocumentsQueryKey() })
    expect(toast.success).toHaveBeenCalledWith('Surat dibatalkan')
  })

  it('reject: kirim catatan; approve gagal 409 menampilkan detail', async () => {
    let sent: unknown
    server.use(
      http.post('/api/v1/letters-out/lo-1/reject', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ data: letter })
      }),
      http.post('/api/v1/letters-out/lo-1/approve', () =>
        HttpResponse.json({ code: 'INVALID_STATE', detail: 'Hanya surat berstatus review' }, { status: 409 }),
      ),
    )
    const rj = renderHookWithProviders(() => useRejectLetterOut())
    await act(() => rj.result.current.mutateAsync({ id: 'lo-1', data: { note: 'Perbaiki' } }))
    expect(sent).toEqual({ note: 'Perbaiki' })
    expect(toast.success).toHaveBeenCalledWith('Surat dikembalikan ke draf')

    const ap = renderHookWithProviders(() => useApproveLetterOut())
    await act(async () => {
      ap.result.current.mutate({ id: 'lo-1' })
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Hanya surat berstatus review'))
  })

  it('delete: invalidasi daftar dan membuang cache detail', async () => {
    server.use(http.delete('/api/v1/letters-out/lo-1', () => new HttpResponse(null, { status: 204 })))
    const { result, client } = renderHookWithProviders(() => useDeleteLetterOut())
    client.setQueryData(getGetLetterOutQueryKey('lo-1'), { data: letter })
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ id: 'lo-1' }))
    expect(spy).toHaveBeenCalledWith({ queryKey: getListLettersOutQueryKey() })
    expect(client.getQueryData(getGetLetterOutQueryKey('lo-1'))).toBeUndefined()
    expect(toast.success).toHaveBeenCalledWith('Draf surat keluar dihapus')
  })
})
