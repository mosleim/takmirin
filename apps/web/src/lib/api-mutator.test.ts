import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiMutator } from './api-mutator'

const json = (status: number, body: unknown, type = 'application/json') =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } })

describe('apiMutator', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'csrf_token=abc; path=/'
  })
  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('mengembalikan body JSON dan memakai credentials include', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: { status: 'ok' } }))
    const out = await apiMutator<{ data: { status: string } }>({
      url: '/api/v1/health',
      method: 'GET',
    })
    expect(out.data.status).toBe('ok')
    expect(fetchMock.mock.calls[0][1].credentials).toBe('include')
  })

  it('menambah X-CSRF-Token pada method tidak aman', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: 1 }))
    await apiMutator({ url: '/api/v1/x', method: 'POST', data: { a: 1 } })
    const headers = fetchMock.mock.calls[0][1].headers as Headers
    expect(headers.get('X-CSRF-Token')).toBe('abc')
    expect(headers.get('Content-Type')).toBe('application/json')
  })

  it('FormData tanpa Content-Type manual', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: 1 }))
    await apiMutator({ url: '/api/v1/x', method: 'POST', data: new FormData() })
    expect((fetchMock.mock.calls[0][1].headers as Headers).has('Content-Type')).toBe(false)
  })

  it('FormData: header multipart bawaan Orval dihapus agar boundary diisi browser', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: 1 }))
    await apiMutator({
      url: '/api/v1/x',
      method: 'POST',
      data: new FormData(),
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    const headers = fetchMock.mock.calls[0][1].headers as Headers
    expect(headers.has('Content-Type')).toBe(false)
    expect(headers.get('X-CSRF-Token')).toBe('abc')
  })

  it('parse problem+json menjadi ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        422,
        {
          title: 'Validation failed',
          status: 422,
          code: 'VALIDATION_ERROR',
          detail: 'x',
          request_id: 'r1',
          errors: [{ field: 'email', message: 'wajib' }],
        },
        'application/problem+json',
      ),
    )
    const err = await apiMutator<never>({ url: '/api/v1/x', method: 'GET' }).catch(
      (e: unknown) => e as ApiError,
    )
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 422, code: 'VALIDATION_ERROR', requestId: 'r1' })
    expect(err.errors[0].field).toBe('email')
  })

  it('401 -> refresh sekali (single-flight) lalu ulangi', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED' }, 'application/problem+json'))
      .mockResolvedValueOnce(json(200, {}))
      .mockResolvedValueOnce(json(200, { data: 'ok' }))
    const out = await apiMutator<{ data: string }>({ url: '/api/v1/x', method: 'GET' })
    expect(out.data).toBe('ok')
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/auth/refresh')
  })

  it('401 setelah refresh gagal -> ApiError 401', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED' }, 'application/problem+json'))
      .mockResolvedValueOnce(json(401, {}))
    const err = await apiMutator<never>({ url: '/api/v1/x', method: 'GET' }).catch(
      (e: unknown) => e as ApiError,
    )
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(401)
  })

  it('respons non-JSON dikembalikan sebagai Blob', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('%PDF', { status: 200, headers: { 'Content-Type': 'application/pdf' } }),
    )
    const out = await apiMutator<Blob>({ url: '/api/v1/x.pdf', method: 'GET' })
    expect(out.size).toBe(4)
    expect(out.type).toBe('application/pdf')
  })
})
