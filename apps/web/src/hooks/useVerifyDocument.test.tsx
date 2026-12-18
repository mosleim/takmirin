import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { getVerifyDocumentQueryKey } from '@/lib/api-generated/documents/documents'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { useVerifyDocument } from './useVerifyDocument'

describe('useVerifyDocument', () => {
  it('mengambil hasil verifikasi memakai kunci Orval', async () => {
    server.use(
      http.get('/api/v1/public/verify/ABCDEFGHJKLM', () =>
        HttpResponse.json({ data: { valid: true, verify_code: 'ABCDEFGHJKLM' } }),
      ),
    )
    const { result, client } = renderHookWithProviders(() => useVerifyDocument('ABCDEFGHJKLM'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.data.valid).toBe(true)
    expect(client.getQueryData(getVerifyDocumentQueryKey('ABCDEFGHJKLM'))).toBeDefined()
  })

  it('404 kode tak dikenal = error; tanpa kode tidak memanggil API', async () => {
    server.use(
      http.get('/api/v1/public/verify/NOPE', () =>
        HttpResponse.json({ code: 'NOT_FOUND', detail: 'x' }, { status: 404 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useVerifyDocument('NOPE'))
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(
      renderHookWithProviders(() => useVerifyDocument(undefined)).result.current.fetchStatus,
    ).toBe('idle')
  })
})
