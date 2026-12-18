import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getGetDocumentQueryKey,
  getGetMySignatureQueryKey,
} from '@/lib/api-generated/documents/documents'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import {
  useDeclineDocument,
  useMySignature,
  useSignDocument,
  useSignerCandidates,
  useUploadMySignature,
} from './useSignature'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

describe('useSignerCandidates & useMySignature', () => {
  it('parameter diterjemahkan ke query string', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/signers/candidates', ({ request }) => {
        seen = new URL(request.url).search
        return HttpResponse.json({ data: [], meta: { page: 1, limit: 20, total: 0 } })
      }),
    )
    const { result } = renderHookWithProviders(() => useSignerCandidates({ q: 'ali' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(new URLSearchParams(seen).get('q')).toBe('ali')
  })

  it('useMySignature memakai kunci Orval; enabled=false tidak memanggil API', async () => {
    server.use(
      http.get('/api/v1/users/me/signature', () =>
        HttpResponse.json({ data: { has_signature: false, url: null } }),
      ),
    )
    const { result, client } = renderHookWithProviders(() => useMySignature())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryData(getGetMySignatureQueryKey())).toBeDefined()
    expect(renderHookWithProviders(() => useMySignature(false)).result.current.fetchStatus).toBe(
      'idle',
    )
  })
})

describe('useUploadMySignature', () => {
  it('mengunggah dan menginvalidasi info tanda tangan', async () => {
    server.use(
      http.put('/api/v1/users/me/signature', () =>
        HttpResponse.json({ data: { has_signature: true, url: '/api/v1/files/f' } }),
      ),
    )
    const { result, client } = renderHookWithProviders(() => useUploadMySignature())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() =>
      result.current.mutateAsync({ data: { file: new Blob(['x'], { type: 'image/png' }) } }),
    )
    expect(spy).toHaveBeenCalledWith({ queryKey: getGetMySignatureQueryKey() })
  })

  it('jalur galat 413: toast detail', async () => {
    server.use(
      http.put('/api/v1/users/me/signature', () =>
        HttpResponse.json({ code: 'FILE_TOO_LARGE', detail: 'Maksimal 300 KB' }, { status: 413 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useUploadMySignature())
    await act(async () => {
      await result.current
        .mutateAsync({ data: { file: new Blob(['x'], { type: 'image/png' }) } })
        .catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Maksimal 300 KB')
  })
})

describe('sign & decline', () => {
  it('useSignDocument: invalidasi detail dokumen', async () => {
    server.use(
      http.post('/api/v1/documents/d-1/sign', () => HttpResponse.json({ data: { id: 'd-1' } })),
    )
    const { result, client } = renderHookWithProviders(() => useSignDocument())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ id: 'd-1' }))
    expect(spy).toHaveBeenCalledWith({ queryKey: getGetDocumentQueryKey('d-1') })
    expect(toast.success).toHaveBeenCalledWith('Dokumen ditandatangani')
  })

  it('useSignDocument: 409 INVALID_STATE menampilkan detail', async () => {
    server.use(
      http.post('/api/v1/documents/d-1/sign', () =>
        HttpResponse.json({ code: 'INVALID_STATE', detail: 'Belum giliran Anda' }, { status: 409 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useSignDocument())
    await act(async () => {
      await result.current.mutateAsync({ id: 'd-1' }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Belum giliran Anda')
  })

  it('useDeclineDocument: kirim alasan', async () => {
    let body: unknown
    server.use(
      http.post('/api/v1/documents/d-1/decline', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: { id: 'd-1' } })
      }),
    )
    const { result } = renderHookWithProviders(() => useDeclineDocument())
    await act(() => result.current.mutateAsync({ id: 'd-1', data: { reason: 'salah' } }))
    expect(body).toEqual({ reason: 'salah' })
    expect(toast.success).toHaveBeenCalledWith('Dokumen ditolak')
  })
})
