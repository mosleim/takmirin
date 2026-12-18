import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { cashReportFilename, useCashReport, useDownloadCashReportPdf } from './useCashReports'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const share = vi.hoisted(() => vi.fn())
vi.mock('@/lib/download', () => ({ shareFileOrDownload: share }))

beforeEach(() => {
  toast.error.mockReset()
  share.mockReset()
  share.mockResolvedValue('downloaded')
})

describe('useCashReports', () => {
  it('menerjemahkan parameter periode ke query string', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/masjid/cash/reports', ({ request }) => {
        url = request.url
        return HttpResponse.json({
          data: { period: 'monthly', from: '2026-07-01', to: '2026-07-31', opening_balance: 0, total_in: 0, total_out: 0, closing_balance: 0, by_category: [], transactions: [] },
        })
      }),
    )
    const { result } = renderHookWithProviders(() => useCashReport({ period: 'monthly', month: '2026-07' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const q = new URL(url).searchParams
    expect(q.get('period')).toBe('monthly')
    expect(q.get('month')).toBe('2026-07')
    expect(q.has('year')).toBe(false)
  })

  it('Ramadan tanpa konfigurasi: 404 menjadi error query (tanpa retry)', async () => {
    server.use(
      http.get('/api/v1/masjid/cash/reports', () =>
        HttpResponse.json({ type: 'about:blank', title: 'Not found', status: 404, code: 'NOT_FOUND', detail: 'Rentang Ramadan 2031 belum diatur' }, { status: 404 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useCashReport({ period: 'ramadan', year: 2031 }))
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect((result.current.error as unknown as Error).message).toBe('Rentang Ramadan 2031 belum diatur')
  })

  it('nama berkas mengikuti server', () => {
    expect(cashReportFilename({ period: 'monthly', month: '2026-07' })).toBe('laporan-kas-monthly-2026-07.pdf')
    expect(cashReportFilename({ period: 'daily', date: '2026-07-15' })).toBe('laporan-kas-daily-2026-07-15.pdf')
    expect(cashReportFilename({ period: 'ramadan', year: 2027 })).toBe('laporan-kas-ramadan-2027.pdf')
  })

  it('unduh PDF: meminta Blob lalu memakai shareFileOrDownload', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/masjid/cash/reports/pdf', ({ request }) => {
        url = request.url
        return new HttpResponse('%PDF-1.4 x', { headers: { 'Content-Type': 'application/pdf' } })
      }),
    )
    const { result } = renderHookWithProviders(() => useDownloadCashReportPdf())
    await act(() => result.current.mutateAsync({ period: 'monthly', month: '2026-07' }))
    expect(new URL(url).searchParams.get('month')).toBe('2026-07')
    expect(share).toHaveBeenCalledTimes(1)
    const [blob, name, mime] = share.mock.calls[0] as [Blob, string, string]
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(0)
    expect(name).toBe('laporan-kas-monthly-2026-07.pdf')
    expect(mime).toBe('application/pdf')
  })

  it('galat unduh: toast ApiError.detail dan tanpa berbagi', async () => {
    server.use(
      http.get('/api/v1/masjid/cash/reports/pdf', () =>
        HttpResponse.json({ type: 'about:blank', title: 'Not found', status: 404, code: 'NOT_FOUND', detail: 'Rentang Ramadan 2031 belum diatur' }, { status: 404 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useDownloadCashReportPdf())
    await act(async () => {
      await result.current.mutateAsync({ period: 'ramadan', year: 2031 }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Rentang Ramadan 2031 belum diatur')
    expect(share).not.toHaveBeenCalled()
  })
})
