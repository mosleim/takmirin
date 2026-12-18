import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getGetDocumentQueryKey,
  getListDocumentsQueryKey,
} from '@/lib/api-generated/documents/documents'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import {
  useCreateDocument,
  useDeleteDocument,
  useDocument,
  useDocumentsList,
  useSetDocumentSigners,
  useStartDocumentSigning,
} from './useDocuments'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const doc = {
  id: 'd-1',
  title: 'SK',
  category: 'umum',
  kind: 'upload',
  status: 'draft',
  signers: [],
  verify_code: 'ABCDEFGHJKLM',
}

beforeEach(() => {
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

describe('useDocumentsList', () => {
  it('menerjemahkan parameter (kosong dibuang) dan memakai kunci query Orval', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/documents', ({ request }) => {
        seen = new URL(request.url).search
        return HttpResponse.json({ data: [doc], meta: { page: 1, limit: 20, total: 1 } })
      }),
    )
    const params = { scope: 'awaiting_my_signature', q: '', page: 2 } as const
    const { result, client } = renderHookWithProviders(() => useDocumentsList(params))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const sp = new URLSearchParams(seen)
    expect(sp.get('scope')).toBe('awaiting_my_signature')
    expect(sp.get('page')).toBe('2')
    expect(sp.has('q')).toBe(false)
    expect(client.getQueryData(getListDocumentsQueryKey(params))).toBeDefined()
  })

  it('jalur galat: 403 menjadi error query', async () => {
    server.use(
      http.get('/api/v1/documents', () =>
        HttpResponse.json({ code: 'FORBIDDEN', detail: 'Tidak boleh' }, { status: 403 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useDocumentsList())
    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})

describe('useDocument', () => {
  it('mengambil detail; tanpa id tidak memanggil API', async () => {
    server.use(http.get('/api/v1/documents/d-1', () => HttpResponse.json({ data: doc })))
    const { result, client } = renderHookWithProviders(() => useDocument('d-1'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryData(getGetDocumentQueryKey('d-1'))).toBeDefined()
    expect(renderHookWithProviders(() => useDocument(undefined)).result.current.fetchStatus).toBe(
      'idle',
    )
  })
})

describe('mutasi dokumen', () => {
  it('useCreateDocument: kirim multipart, invalidasi daftar, toast sukses', async () => {
    server.use(
      http.post('/api/v1/documents', () => HttpResponse.json({ data: doc }, { status: 201 })),
    )
    const { result, client } = renderHookWithProviders(() => useCreateDocument())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() =>
      result.current.mutateAsync({
        data: {
          title: 'SK',
          category: 'umum',
          file: new Blob(['%PDF'], { type: 'application/pdf' }),
        },
      }),
    )
    expect(spy).toHaveBeenCalledWith({ queryKey: getListDocumentsQueryKey() })
    expect(toast.success).toHaveBeenCalledWith('Dokumen diunggah')
  })

  it('useSetDocumentSigners: PUT daftar id berurutan dan invalidasi detail', async () => {
    let body: unknown
    server.use(
      http.put('/api/v1/documents/d-1/signers', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: doc })
      }),
    )
    const { result, client } = renderHookWithProviders(() => useSetDocumentSigners())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() =>
      result.current.mutateAsync({ id: 'd-1', data: { signer_user_ids: ['u1', 'u2'] } }),
    )
    expect(body).toEqual({ signer_user_ids: ['u1', 'u2'] })
    expect(spy).toHaveBeenCalledWith({ queryKey: getGetDocumentQueryKey('d-1') })
  })

  it('useStartDocumentSigning: invalidasi detail + toast', async () => {
    server.use(
      http.post('/api/v1/documents/d-1/start-signing', () => HttpResponse.json({ data: doc })),
    )
    const { result, client } = renderHookWithProviders(() => useStartDocumentSigning())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ id: 'd-1' }))
    expect(spy).toHaveBeenCalledWith({ queryKey: getGetDocumentQueryKey('d-1') })
    expect(toast.success).toHaveBeenCalled()
  })

  it('useDeleteDocument: hapus cache detail', async () => {
    server.use(http.delete('/api/v1/documents/d-1', () => new HttpResponse(null, { status: 204 })))
    const { result, client } = renderHookWithProviders(() => useDeleteDocument())
    client.setQueryData(getGetDocumentQueryKey('d-1'), { data: doc })
    await act(() => result.current.mutateAsync({ id: 'd-1' }))
    expect(client.getQueryData(getGetDocumentQueryKey('d-1'))).toBeUndefined()
  })

  it('jalur galat: toast memakai ApiError.detail', async () => {
    server.use(
      http.delete('/api/v1/documents/d-1', () =>
        HttpResponse.json({ code: 'DOCUMENT_LOCKED', detail: 'Dokumen terkunci' }, { status: 409 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useDeleteDocument())
    await act(async () => {
      await result.current.mutateAsync({ id: 'd-1' }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Dokumen terkunci')
  })
})
