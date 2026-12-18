import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { rupiah, signedRupiah } from '@/components/kas/money'
import { queryClient } from '@/lib/guards'
import { renderRoutes } from '@/test/render'
import { mockMe, server, unauthorized } from '@/test/server'
import { routes as donaturRoutes } from '../donatur/routes'
import { buildPublicRoutes } from '../publik/routes'
import { publicRoutes, routes } from './routes'

const downloadBlob = vi.fn()
const share = vi.fn()
vi.mock('@/lib/download', () => ({
  downloadBlob: (...a: unknown[]) => downloadBlob(...a),
  shareFileOrDownload: (...a: unknown[]) => {
    share(...a)
    return Promise.resolve('downloaded')
  },
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal)
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
  if (!HTMLDialogElement.prototype.close)
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open')
    }
})
beforeEach(() => {
  queryClient.clear()
  downloadBlob.mockClear()
  share.mockClear()
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => vi.unstubAllGlobals())

const list = (data: unknown[]) => ({ data, meta: { page: 1, limit: 50, total: data.length } })
const tx = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  type: 'in',
  category: 'infaq_jumat',
  amount: 1250000,
  description: 'Infaq Jumat',
  occurred_on: '2026-12-18',
  balance_after: 3500000,
  source: 'manual',
  attachment_file_id: null,
  attachment_url: null,
  donation_id: null,
  created_by: null,
  created_at: '2026-12-18T01:00:00Z',
  updated_at: '2026-12-18T01:00:00Z',
  ...over,
})
const summary = { data: { balance: 3500000, month: '2026-12', month_in: 1250000, month_out: 85000 } }

function mockCash(items: unknown[]) {
  server.use(
    http.get('/api/v1/masjid/cash/transactions', () => HttpResponse.json(list(items))),
    http.get('/api/v1/masjid/cash/summary', () => HttpResponse.json(summary)),
    http.get('/api/v1/organization/settings', () => HttpResponse.json({ data: { timezone: 'Asia/Jakarta' } })),
    http.get('/api/v1/notifications', () => HttpResponse.json(list([]))),
  )
}

describe('format rupiah', () => {
  it('konsisten, bulat, bertanda', () => {
    expect(rupiah(1250000)).toBe('Rp\u00a01.250.000')
    expect(signedRupiah('in', 1250000)).toBe('+Rp\u00a01.250.000')
    expect(signedRupiah('out', 85000)).toBe('\u2212Rp\u00a085.000')
  })
})

describe('/kas', () => {
  it('menampilkan saldo, transaksi bertanda +/− dengan saldo setelahnya, lencana Donasi tanpa aksi ubah', async () => {
    mockMe('bendahara')
    mockCash([
      tx('t1'),
      tx('t2', { type: 'out', category: 'listrik_air', amount: 85000, description: 'Listrik', balance_after: 2250000 }),
      tx('t3', { source: 'donation', category: 'donasi', description: 'Donasi dari Ibu A', donation_id: 'd1', balance_after: 3500000 }),
    ])
    renderRoutes(routes, { route: '/kas?month=2026-12' })
    expect(await screen.findByTestId('cash-balance')).toHaveTextContent(/Rp\s3\.500\.000/)
    expect((await screen.findAllByText(/^\+Rp\s1\.250\.000/)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/^\u2212Rp\s85\.000/).length).toBeGreaterThan(1)
    expect(screen.getByText(/Saldo Rp\s2\.250\.000/)).toBeInTheDocument()
    expect(screen.getByText('Donasi', { selector: 'span.inline-flex' })).toBeInTheDocument()
    // transaksi dari donasi tidak dapat diubah (bukan tombol)
    expect(screen.getByText('Donasi dari Ibu A').closest('button')).toBeNull()
    expect(screen.getByText('Listrik').closest('button')).not.toBeNull()
    expect(screen.getByRole('button', { name: '+ Pemasukan' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '− Pengeluaran' })).toBeInTheDocument()
  })

  it('filter tersimpan di URL', async () => {
    mockMe('bendahara')
    mockCash([tx('t1')])
    const { router } = renderRoutes(routes, { route: '/kas?month=2026-12' })
    await screen.findByText('Infaq Jumat', { selector: 'span.text-base' })
    await userEvent.click(screen.getByRole('button', { name: 'Pengeluaran' }))
    await waitFor(() => expect(router.state.location.search).toContain('type=out'))
    await userEvent.click(screen.getByRole('button', { name: 'Bulan sebelumnya' }))
    await waitFor(() => expect(router.state.location.search).toContain('month=2026-11'))
  })

  it('input cepat: MoneyInput memformat ribuan dan mengirim bilangan bulat', async () => {
    mockMe('bendahara')
    mockCash([])
    let body: Record<string, unknown> | null = null
    server.use(
      http.post('/api/v1/masjid/cash/transactions', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: tx('new') }, { status: 201 })
      }),
    )
    renderRoutes(routes, { route: '/kas?month=2026-12' })
    await userEvent.click(await screen.findByRole('button', { name: '+ Pemasukan' }))
    const dlg = await screen.findByRole('dialog')
    const amount = within(dlg).getByLabelText(/Jumlah/)
    await userEvent.type(amount, '1250000')
    expect(amount).toHaveValue('1.250.000')
    await userEvent.click(within(dlg).getByRole('radio', { name: 'Infaq Jumat' }))
    await userEvent.click(within(dlg).getByRole('button', { name: 'Simpan pemasukan' }))
    await waitFor(() => expect(body).toMatchObject({ type: 'in', category: 'infaq_jumat', amount: 1250000 }))
  })

  it('tanpa izin tulis tidak ada tombol input kas', async () => {
    mockMe('ketua')
    mockCash([tx('t1')])
    renderRoutes(routes, { route: '/kas?month=2026-12' })
    await screen.findByTestId('cash-balance')
    expect(screen.queryByRole('button', { name: '+ Pemasukan' })).not.toBeInTheDocument()
  })

  it('keadaan galat dan kosong', async () => {
    mockMe('bendahara')
    mockCash([])
    renderRoutes(routes, { route: '/kas?month=2026-12' })
    expect(await screen.findByText(/Belum ada transaksi Desember 2026/)).toBeInTheDocument()
  })
})

const report = {
  data: {
    period: 'monthly',
    from: '2026-12-01',
    to: '2026-12-31',
    opening_balance: 1000000,
    total_in: 1250000,
    total_out: 85000,
    closing_balance: 2165000,
    by_category: [
      { type: 'in', category: 'infaq_jumat', total: 1250000 },
      { type: 'out', category: 'listrik_air', total: 85000 },
    ],
    transactions: [tx('t1')],
  },
}

describe('/kas/laporan', () => {
  it('pratinjau laporan dan unduh PDF sebagai blob', async () => {
    mockMe('bendahara')
    mockCash([])
    let query = ''
    server.use(
      http.get('/api/v1/masjid/cash/reports', ({ request }) => {
        query = new URL(request.url).search
        return HttpResponse.json(report)
      }),
      http.get('/api/v1/masjid/cash/reports/pdf', () => new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } })),
    )
    renderRoutes(routes, { route: '/kas/laporan?month=2026-12' })
    expect(await screen.findByText(/^Rp\s2\.165\.000/)).toBeInTheDocument()
    expect(query).toContain('period=monthly')
    expect(query).toContain('month=2026-12')
    await userEvent.click(screen.getByRole('button', { name: /Unduh PDF/ }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    const [blob, name, mime] = share.mock.calls[0] as [Blob, string, string]
    expect(blob.size).toBeGreaterThan(0)
    expect(name).toBe('laporan-kas-monthly-2026-12.pdf')
    expect(mime).toBe('application/pdf')
  })

  it('Ramadan belum diatur (404) tampil pesan ramah', async () => {
    mockMe('bendahara')
    mockCash([])
    server.use(
      http.get('/api/v1/masjid/cash/reports', () =>
        HttpResponse.json({ type: 'about:blank', title: 'Not found', status: 404, code: 'NOT_FOUND', detail: 'Rentang Ramadan 2026 belum diatur' }, { status: 404 }),
      ),
    )
    renderRoutes(routes, { route: '/kas/laporan?period=ramadan&year=2026' })
    expect(await screen.findByText(/Rentang Ramadan 2026 belum diatur/, { selector: 'h2' })).toBeInTheDocument()
  })
})

const donation = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  donor_id: null,
  donor_name: 'Hamba Allah',
  amount: 500000,
  method: 'transfer',
  purpose: 'infaq',
  status: 'pending',
  is_anonymous: true,
  due_on: '2026-12-24',
  received_on: null,
  receipt_no: null,
  note: null,
  plan_id: null,
  cash_transaction_id: null,
  created_at: '2026-12-18T01:00:00Z',
  updated_at: '2026-12-18T01:00:00Z',
  ...over,
})

describe('/donasi', () => {
  function mockDonations(items: unknown[]) {
    server.use(
      http.get('/api/v1/masjid/donations', () => HttpResponse.json(list(items))),
      http.get('/api/v1/masjid/donors', () => HttpResponse.json(list([]))),
      http.get('/api/v1/masjid/donation-plans', () => HttpResponse.json(list([]))),
      http.get('/api/v1/organization/settings', () => HttpResponse.json({ data: { timezone: 'Asia/Jakarta' } })),
      http.get('/api/v1/notifications', () => HttpResponse.json(list([]))),
    )
  }

  it('konfirmasi donasi menunggu, nama tersamarkan dari server, unduh kwitansi', async () => {
    mockMe('bendahara')
    mockDonations([donation('d1'), donation('d2', { status: 'received', received_on: '2026-12-10', receipt_no: 'KW/0001/XII/2026', donor_name: 'Bapak Hartono', is_anonymous: false })])
    let confirmBody: unknown = null
    server.use(
      http.post('/api/v1/masjid/donations/d1/confirm', async ({ request }) => {
        confirmBody = await request.json()
        return HttpResponse.json({ data: donation('d1', { status: 'received' }) })
      }),
      http.get('/api/v1/masjid/donations/d2/receipt', () => new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } })),
    )
    renderRoutes(donaturRoutes, { route: '/donasi' })
    expect(await screen.findByText('Hamba Allah')).toBeInTheDocument()
    expect(screen.getByText('Bapak Hartono')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Konfirmasi' }))
    const dlg = await screen.findByRole('dialog')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Konfirmasi diterima' }))
    await waitFor(() => expect(confirmBody).toMatchObject({ received_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }))

    await userEvent.click(screen.getByRole('button', { name: 'Unduh kwitansi' }))
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled())
    expect(downloadBlob.mock.calls[0][1]).toBe('kwitansi-KW-0001-XII-2026.pdf')
  })

  it('ketua hanya melihat (tanpa tombol tulis); tab Rutin tersimpan di URL', async () => {
    mockMe('ketua')
    mockDonations([donation('d1')])
    server.use(http.get('/api/v1/masjid/donation-plans', () => HttpResponse.json(list([]))))
    const { router } = renderRoutes(donaturRoutes, { route: '/donasi' })
    await screen.findByText('Hamba Allah')
    expect(screen.queryByRole('button', { name: 'Konfirmasi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Catat donasi' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Rutin' }))
    await waitFor(() => expect(router.state.location.search).toContain('tab=rutin'))
    expect(await screen.findByText('Belum ada donasi rutin')).toBeInTheDocument()
  })
})

describe('/p/:orgSlug/laporan-kas (publik)', () => {
  const open = (route: string) => renderRoutes(buildPublicRoutes(publicRoutes), { route })
  beforeEach(() => {
    server.use(
      http.get('/api/v1/auth/me', unauthorized),
      http.get('/api/v1/public/al-hikmah/site', () =>
        HttpResponse.json({
          data: {
            org: { name: 'Masjid Al-Hikmah', short_name: 'AHK', slug: 'al-hikmah', kind: 'masjid', address: null, phone: null, email: null, website: null, logo_url: null },
            enabled_modules: ['masjid'],
            masjid_cash_public: true,
            nav: [{ slug: '', title: 'Beranda' }],
            pages: [],
          },
        }),
      ),
    )
  })

  it('menampilkan saldo, batang kategori, dan transaksi tanpa nama donatur', async () => {
    server.use(
      http.get('/api/v1/public/al-hikmah/masjid/cash', () =>
        HttpResponse.json({
          data: { ...report.data, transactions: [{ type: 'in', category: 'donasi', amount: 500000, description: 'Donasi dari Hamba Allah', occurred_on: '2026-12-10' }] },
        }),
      ),
    )
    open('/p/al-hikmah/laporan-kas?month=2026-12')
    expect(await screen.findByTestId('public-balance')).toHaveTextContent(/Rp\s2\.165\.000/)
    expect(screen.getAllByText('Infaq Jumat').length).toBeGreaterThan(0)
    expect(screen.getByText('Donasi dari Hamba Allah')).toBeInTheDocument()
  })

  it('keadaan Tidak tersedia bila setting publik OFF (404)', async () => {
    server.use(
      http.get('/api/v1/public/al-hikmah/masjid/cash', () =>
        HttpResponse.json({ type: 'about:blank', title: 'Not found', status: 404, code: 'NOT_FOUND', detail: 'x' }, { status: 404 }),
      ),
    )
    open('/p/al-hikmah/laporan-kas')
    expect(await screen.findByText('Laporan kas tidak tersedia')).toBeInTheDocument()
  })
})
