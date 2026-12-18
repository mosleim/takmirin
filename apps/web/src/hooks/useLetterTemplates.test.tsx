import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getGetLetterTemplateQueryKey,
  getListLetterTemplatesQueryKey,
} from '@/lib/api-generated/lettersout/lettersout'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import {
  useCreateLetterTemplate,
  useDeleteLetterTemplate,
  useLetterTemplate,
  useLetterTemplates,
  useUpdateLetterTemplate,
} from './useLetterTemplates'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const tpl = {
  id: 't-1',
  name: 'Undangan',
  code: 'UM',
  subject_default: null,
  body_html: '<p>{{nomor}}</p>',
  is_active: true,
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

describe('useLetterTemplates', () => {
  it('menerjemahkan parameter dan memakai kunci query Orval', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/letter-templates', ({ request }) => {
        seen = new URL(request.url).search
        return HttpResponse.json({ data: [tpl], meta: { page: 1, limit: 20, total: 1 } })
      }),
    )
    const params = { q: 'und', sort: 'name' } as const
    const { result, client } = renderHookWithProviders(() => useLetterTemplates(params))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const sp = new URLSearchParams(seen)
    expect(sp.get('q')).toBe('und')
    expect(sp.get('sort')).toBe('name')
    expect(client.getQueryData(getListLetterTemplatesQueryKey(params))).toBeDefined()
  })

  it('jalur galat: 403 menjadi error query', async () => {
    server.use(
      http.get('/api/v1/letter-templates', () =>
        HttpResponse.json({ code: 'FORBIDDEN', detail: 'Tidak boleh' }, { status: 403 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useLetterTemplates())
    await waitFor(() => expect(result.current.isError).toBe(true))
  })

  it('detail: tanpa id tidak memanggil API', async () => {
    server.use(http.get('/api/v1/letter-templates/t-1', () => HttpResponse.json({ data: tpl })))
    const { result, client } = renderHookWithProviders(() => useLetterTemplate('t-1'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryData(getGetLetterTemplateQueryKey('t-1'))).toBeDefined()
    const none = renderHookWithProviders(() => useLetterTemplate(undefined))
    expect(none.result.current.fetchStatus).toBe('idle')
  })
})

describe('mutasi templat', () => {
  it('create: invalidasi daftar + toast; gagal 422 menampilkan detail', async () => {
    server.use(http.post('/api/v1/letter-templates', () => HttpResponse.json({ data: tpl }, { status: 201 })))
    const { result, client } = renderHookWithProviders(() => useCreateLetterTemplate())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ data: { name: 'U', code: 'UM', body_html: '<p>x</p>' } }))
    expect(spy).toHaveBeenCalledWith({ queryKey: getListLetterTemplatesQueryKey() })
    expect(toast.success).toHaveBeenCalledWith('Templat surat dibuat')

    server.use(
      http.post('/api/v1/letter-templates', () =>
        HttpResponse.json({ code: 'VALIDATION_ERROR', detail: 'Placeholder tidak dikenal: {{foo}}' }, { status: 422 }),
      ),
    )
    await act(async () => {
      result.current.mutate({ data: { name: 'U', code: 'UM', body_html: '{{foo}}' } })
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Placeholder tidak dikenal: {{foo}}'))
  })

  it('update: invalidasi daftar + detail', async () => {
    server.use(http.patch('/api/v1/letter-templates/t-1', () => HttpResponse.json({ data: tpl })))
    const { result, client } = renderHookWithProviders(() => useUpdateLetterTemplate())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ id: 't-1', data: { name: 'Baru' } }))
    expect(spy).toHaveBeenCalledWith({ queryKey: getListLetterTemplatesQueryKey() })
    expect(spy).toHaveBeenCalledWith({ queryKey: getGetLetterTemplateQueryKey('t-1') })
    expect(toast.success).toHaveBeenCalledWith('Templat surat disimpan')
  })

  it('delete: invalidasi daftar dan membuang cache detail', async () => {
    server.use(http.delete('/api/v1/letter-templates/t-1', () => new HttpResponse(null, { status: 204 })))
    const { result, client } = renderHookWithProviders(() => useDeleteLetterTemplate())
    client.setQueryData(getGetLetterTemplateQueryKey('t-1'), { data: tpl })
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ id: 't-1' }))
    expect(spy).toHaveBeenCalledWith({ queryKey: getListLetterTemplatesQueryKey() })
    expect(client.getQueryData(getGetLetterTemplateQueryKey('t-1'))).toBeUndefined()
    expect(toast.success).toHaveBeenCalledWith('Templat surat dihapus')
  })
})
