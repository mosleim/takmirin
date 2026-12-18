import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { useCashSummary } from './useCash'
import { useDonationMutations, useDonationsList, useDownloadDonationReceipt } from './useDonations'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const share = vi.hoisted(() => vi.fn())
vi.mock('@/lib/download', () => ({ shareFileOrDownload: share }))

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
  share.mockReset()
  share.mockResolvedValue('shared')
})

const empty = { data: [], meta: { page: 1, limit: 20, total: 0 } }

describe('useDonations', () => {
  it('menerjemahkan filter ke query string', async () => {
    let url = ''
    server.use(
      http.get('/api/v1/masjid/donations', ({ request }) => {
        url = request.url
        return HttpResponse.json(empty)
      }),
    )
    const { result } = renderHookWithProviders(() =>
      useDonationsList({ status: 'pending', purpose: 'zakat', donor_id: 'd1', from: '2026-07-01', to: '2026-07-31', q: 'budi' }),
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const q = new URL(url).searchParams
    expect([q.get('status'), q.get('purpose'), q.get('donor_id'), q.get('from'), q.get('to'), q.get('q')]).toEqual([
      'pending', 'zakat', 'd1', '2026-07-01', '2026-07-31', 'budi',
    ])
  })

  it('konfirmasi donasi: invalidasi daftar donasi dan ringkasan kas', async () => {
    let donations = 0
    let summaries = 0
    server.use(
      http.get('/api/v1/masjid/donations', () => {
        donations++
        return HttpResponse.json(empty)
      }),
      http.get('/api/v1/masjid/cash/summary', () => {
        summaries++
        return HttpResponse.json({ data: { balance: 0, month: '2026-07', month_in: 0, month_out: 0 } })
      }),
      http.post('/api/v1/masjid/donations/d1/confirm', async ({ request }) => {
        expect(await request.json()).toEqual({ received_on: '2026-07-10' })
        return HttpResponse.json({ data: { id: 'd1', status: 'received', receipt_no: 'KW/0001/VII/2026' } })
      }),
    )
    const { result } = renderHookWithProviders(() => ({ l: useDonationsList(), s: useCashSummary(), m: useDonationMutations() }))
    await waitFor(() => expect(result.current.l.isSuccess && result.current.s.isSuccess).toBe(true))
    await act(() => result.current.m.confirm.mutateAsync({ id: 'd1', data: { received_on: '2026-07-10' } }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Donasi dikonfirmasi'))
    await waitFor(() => expect(donations).toBeGreaterThan(1))
    await waitFor(() => expect(summaries).toBeGreaterThan(1))
  })

  it('create/cancel/remove memanggil endpoint yang tepat; galat 409 memakai detail', async () => {
    const seen: string[] = []
    server.use(
      http.post('/api/v1/masjid/donations', () => {
        seen.push('create')
        return HttpResponse.json({ data: { id: 'd2' } }, { status: 201 })
      }),
      http.post('/api/v1/masjid/donations/d2/cancel', () => {
        seen.push('cancel')
        return HttpResponse.json(
          { type: 'about:blank', title: 'Invalid state', status: 409, code: 'INVALID_STATE', detail: 'Hanya donasi yang menunggu konfirmasi yang dapat dibatalkan' },
          { status: 409 },
        )
      }),
      http.delete('/api/v1/masjid/donations/d2', () => {
        seen.push('remove')
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { result } = renderHookWithProviders(() => useDonationMutations())
    await act(() => result.current.create.mutateAsync({ data: { donor_name: 'A', amount: 1000, method: 'tunai', purpose: 'infaq' } }))
    await act(async () => {
      await result.current.cancel.mutateAsync({ id: 'd2' }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Hanya donasi yang menunggu konfirmasi yang dapat dibatalkan')
    await act(() => result.current.remove.mutateAsync({ id: 'd2' }))
    expect(seen).toEqual(['create', 'cancel', 'remove'])
    expect(toast.success).toHaveBeenCalledWith('Donasi dicatat')
    expect(toast.success).toHaveBeenCalledWith('Donasi dihapus')
  })

  it('kwitansi: Blob diteruskan ke shareFileOrDownload dengan nama dari nomor kwitansi', async () => {
    server.use(
      http.get('/api/v1/masjid/donations/d1/receipt', () => new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } })),
      http.get('/api/v1/masjid/donations/d9/receipt', () =>
        HttpResponse.json({ type: 'about:blank', title: 'Invalid state', status: 409, code: 'INVALID_STATE', detail: 'Kwitansi hanya tersedia untuk donasi yang sudah diterima' }, { status: 409 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useDownloadDonationReceipt())
    await act(() => result.current.mutateAsync({ id: 'd1', receiptNo: 'KW/0001/VII/2026' }))
    const [blob, name, mime] = share.mock.calls[0] as [Blob, string, string]
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(0)
    expect(name).toBe('kwitansi-KW-0001-VII-2026.pdf')
    expect(mime).toBe('application/pdf')
    await act(async () => {
      await result.current.mutateAsync({ id: 'd9' }).catch(() => undefined)
    })
    expect(toast.error).toHaveBeenCalledWith('Kwitansi hanya tersedia untuk donasi yang sudah diterima')
    expect(share).toHaveBeenCalledTimes(1)
  })
})
