import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { getListAuditLogsQueryKey } from '@/lib/api-generated/audit/audit'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { useAuditLogs } from './useAuditLogs'

describe('useAuditLogs', () => {
  it('menerjemahkan filter ke query string (kosong dibuang) dan memakai kunci Orval', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/audit-logs', ({ request }) => {
        seen = new URL(request.url).search
        return HttpResponse.json({ data: [], meta: { page: 1, limit: 20, total: 0 } })
      }),
    )
    const params = { entity_type: 'document', action: 'sign', q: '' } as const
    const { result, client } = renderHookWithProviders(() => useAuditLogs(params))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const sp = new URLSearchParams(seen)
    expect(sp.get('entity_type')).toBe('document')
    expect(sp.get('action')).toBe('sign')
    expect(sp.has('q')).toBe(false)
    expect(client.getQueryData(getListAuditLogsQueryKey(params))).toBeDefined()
  })

  it('jalur galat: 403', async () => {
    server.use(
      http.get('/api/v1/audit-logs', () =>
        HttpResponse.json({ code: 'FORBIDDEN', detail: 'x' }, { status: 403 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useAuditLogs())
    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})
