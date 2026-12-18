import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/render'
import { useMemberImportCommit, useMemberImportPreview } from './useMemberImport'
import { useCreateMember, useDeleteMember, useMember, useMembersList } from './useMembers'

const toast = { success: vi.fn(), error: vi.fn() }
vi.mock('sonner', () => ({
  toast: { success: (m: string) => toast.success(m), error: (m: string) => toast.error(m) },
}))

afterEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})

describe('useMembersList / useMember', () => {
  it('menerjemahkan parameter ke query string', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/members', ({ request }) => {
        url = request.url
        return HttpResponse.json({ data: [], meta: { page: 1, limit: 20, total: 0 } })
      }),
    )
    const { result } = renderHookWithProviders(() =>
      useMembersList({ q: 'ahmad', status: 'active', sort: '-full_name', page: 2 }),
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const p = new URL(url).searchParams
    expect([p.get('q'), p.get('status'), p.get('sort'), p.get('page')]).toEqual([
      'ahmad',
      'active',
      '-full_name',
      '2',
    ])
  })

  it('useMember tanpa id tidak memanggil API', () => {
    const { result } = renderHookWithProviders(() => useMember(undefined))
    expect(result.current.fetchStatus).toBe('idle')
  })
})

describe('mutasi anggota', () => {
  it('buat: invalidasi daftar anggota + toast sukses', async () => {
    server.use(
      http.post('/api/v1/members', () =>
        HttpResponse.json({ data: { id: 'm1' } }, { status: 201 }),
      ),
    )
    document.cookie = 'csrf_token=t; path=/'
    const { result, client } = renderHookWithProviders(() => useCreateMember())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ data: { full_name: 'Budi' } }))
    expect(spy.mock.calls.map((c) => (c[0]?.queryKey as string[])[0])).toContain('/api/v1/members')
    expect(toast.success).toHaveBeenCalledWith('Anggota ditambahkan')
  })

  it('hapus ditolak 409: toast detail galat', async () => {
    server.use(
      http.delete('/api/v1/members/m1', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            code: 'CONFLICT',
            detail: 'Anggota masih memegang jabatan aktif',
          },
          { status: 409 },
        ),
      ),
    )
    document.cookie = 'csrf_token=t; path=/'
    const { result } = renderHookWithProviders(() => useDeleteMember())
    await act(async () => {
      await result.current.mutateAsync({ id: 'm1' }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Anggota masih memegang jabatan aktif')
  })
})

describe('impor anggota', () => {
  it('pratinjau mengirim multipart dan mengembalikan token', async () => {
    let ct = ''
    server.use(
      http.post('/api/v1/members/import/preview', ({ request }) => {
        ct = request.headers.get('content-type') ?? ''
        return HttpResponse.json({
          data: {
            import_token: 'tok',
            total_rows: 1,
            valid_rows: 1,
            error_rows: 0,
            errors: [],
            sample: [],
          },
        })
      }),
    )
    document.cookie = 'csrf_token=t; path=/'
    const { result } = renderHookWithProviders(() => useMemberImportPreview())
    const res = await act(() =>
      result.current.mutateAsync({
        data: { file: new Blob(['nama_lengkap\nA'], { type: 'text/csv' }) },
      }),
    )
    expect(ct).toContain('multipart/form-data')
    expect(res.data.import_token).toBe('tok')
  })

  it('commit: invalidasi daftar anggota + toast ringkasan', async () => {
    server.use(
      http.post('/api/v1/members/import/commit', () =>
        HttpResponse.json({ data: { created: 3, skipped: 1 } }),
      ),
    )
    document.cookie = 'csrf_token=t; path=/'
    const { result, client } = renderHookWithProviders(() => useMemberImportCommit())
    const spy = vi.spyOn(client, 'invalidateQueries')
    await act(() => result.current.mutateAsync({ data: { import_token: 'tok' } }))
    expect(spy).toHaveBeenCalledWith({ queryKey: ['/api/v1/members'] })
    expect(toast.success).toHaveBeenCalledWith('3 anggota diimpor, 1 dilewati')
  })

  it('commit gagal 422: toast detail', async () => {
    server.use(
      http.post('/api/v1/members/import/commit', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Validation failed',
            status: 422,
            code: 'VALIDATION_ERROR',
            detail: 'Impor dibatalkan: 2 baris tidak valid',
          },
          { status: 422 },
        ),
      ),
    )
    document.cookie = 'csrf_token=t; path=/'
    const { result } = renderHookWithProviders(() => useMemberImportCommit())
    await act(async () => {
      await result.current.mutateAsync({ data: { import_token: 'tok' } }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Impor dibatalkan: 2 baris tidak valid')
  })
})
