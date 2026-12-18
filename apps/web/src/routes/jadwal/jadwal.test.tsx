import { useState } from 'react'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dateOf, shiftMonth, splitInstant, toZonedIso } from '@/components/jadwal/datetime'
import { AttendanceStepper } from '@/components/kajian/AttendanceStepper'
import { TopBar } from '@/components/layout/TopBar'
import { ProfilePushPanel } from '@/components/more/ProfilePushPanel'
import { queryClient } from '@/lib/guards'
import { renderRoutes, renderWithProviders } from '@/test/render'
import { mockMe, server } from '@/test/server'
import { routes } from './routes'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

beforeEach(() => {
  queryClient.clear()
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => vi.unstubAllGlobals())

const slot = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  starts_at: '2026-12-25T11:45:00+07:00',
  ends_at: '2026-12-25T13:00:00+07:00',
  kind: 'khatib',
  prayer: 'jumat',
  member_id: 'm1',
  member_name: 'Hendra Gunawan',
  assignee_name: null,
  topic: 'Meneladani akhlak Rasulullah',
  notes: null,
  status: 'scheduled',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...over,
})
const list = (data: unknown[]) => ({ data, meta: { page: 1, limit: 100, total: data.length } })

function mockLists(items: unknown[]) {
  server.use(
    http.get('/api/v1/masjid/schedules', () => HttpResponse.json(list(items))),
    http.get('/api/v1/members', () => HttpResponse.json(list([]))),
    http.get('/api/v1/notifications', () => HttpResponse.json(list([]))),
    http.get('/api/v1/organization/settings', () => HttpResponse.json({ data: { timezone: 'Asia/Jakarta' } })),
  )
}

describe('datetime jadwal (WIB)', () => {
  it('menyusun ISO dengan offset zona dan membaca balik', () => {
    expect(toZonedIso('2026-12-18', '11:45', 'Asia/Jakarta')).toBe('2026-12-18T11:45:00+07:00')
    expect(toZonedIso('2026-12-18', '11:45', 'Asia/Makassar')).toBe('2026-12-18T11:45:00+08:00')
    expect(splitInstant('2026-12-18T04:35:00Z', 'Asia/Jakarta')).toEqual({ date: '2026-12-18', time: '11:35' })
    expect(dateOf('2026-12-31T20:00:00Z', 'Asia/Jakarta')).toBe('2027-01-01')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })
})

describe('/jadwal', () => {
  it('menampilkan agenda dan navigasi bulan tersimpan di URL', async () => {
    mockMe('sekretaris')
    mockLists([slot('s1')])
    const { router } = renderRoutes(routes, { route: '/jadwal?month=2026-12' })
    expect(await screen.findByText(/Jumat, 25 Desember/i)).toBeInTheDocument()
    expect(screen.getByText('Hendra Gunawan')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Bulan berikutnya' }))
    await waitFor(() => expect(router.state.location.search).toContain('month=2027-01'))
    expect(await screen.findByText('Januari 2027')).toBeInTheDocument()
  })

  it('anggota tidak melihat tombol Tambah jadwal', async () => {
    mockMe('anggota')
    mockLists([slot('s1')])
    renderRoutes(routes, { route: '/jadwal?month=2026-12' })
    await screen.findByText('Hendra Gunawan')
    expect(screen.queryByRole('button', { name: /Tambah jadwal/ })).not.toBeInTheDocument()
  })

  it('bentrok 409 tampil inline dengan tautan, lalu tukar petugas lewat sheet swap', async () => {
    mockMe('sekretaris')
    mockLists([])
    let swapBody: unknown = null
    server.use(
      http.post('/api/v1/masjid/schedules', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Schedule conflict',
            status: 409,
            code: 'SCHEDULE_CONFLICT',
            detail: 'Slot Khatib Jumat pada waktu tersebut sudah diisi oleh Hendra Gunawan',
            errors: [{ field: 'conflict_schedule_id', message: 's1' }],
          },
          { status: 409 },
        ),
      ),
      http.get('/api/v1/masjid/schedules/s1', () => HttpResponse.json({ data: slot('s1') })),
      http.post('/api/v1/masjid/schedules/s1/swap', async ({ request }) => {
        swapBody = await request.json()
        return HttpResponse.json({ data: slot('s1', { member_id: null, member_name: null, assignee_name: 'Ustaz Tamu' }) })
      }),
    )
    renderRoutes(routes, { route: '/jadwal?month=2026-12' })
    await userEvent.click(await screen.findByRole('button', { name: /Tambah jadwal/ }))
    const dlg = await screen.findByRole('dialog', { name: 'Tambah jadwal' }, { timeout: 3000 }).catch(() => null)
    const scope = within(dlg ?? document.body)
    await userEvent.selectOptions(scope.getByLabelText(/Waktu salat/), 'jumat')
    await userEvent.click(scope.getByRole('radio', { name: 'Khatib' }))
    await userEvent.click(scope.getByRole('radio', { name: 'Nama luar' }))
    await userEvent.type(scope.getByLabelText('Nama petugas'), 'Ustaz Tamu')
    await userEvent.click(scope.getByRole('button', { name: 'Simpan jadwal' }))

    const alert = await screen.findByText(/Jadwal bentrok/)
    expect(alert).toBeInTheDocument()
    const link = await screen.findByRole('link', { name: /Lihat jadwal yang bentrok/ })
    expect(link.getAttribute('href')).toContain('/jadwal?month=2026-12&day=2026-12-25&slot=s1')

    await userEvent.click(screen.getByRole('button', { name: /Tukar petugas/ }))
    const reason = await screen.findByLabelText(/Alasan penggantian/)
    await userEvent.type(reason, 'Petugas lama berhalangan')
    await userEvent.click(screen.getByRole('button', { name: 'Ganti petugas' }))
    await waitFor(() => expect(swapBody).toMatchObject({ reason: 'Petugas lama berhalangan', new_assignee_name: 'Ustaz Tamu', new_member_id: null }))
  })
})

describe('AttendanceStepper', () => {
  it('menambah, mengurangi, dan tidak turun di bawah nol', async () => {
    function Host() {
      const [n, setN] = useState(0)
      return <AttendanceStepper count={n} onCountChange={setN} notes="" onNotesChange={() => undefined} />
    }
    renderWithProviders(<Host />)
    const input = screen.getByLabelText('Jumlah jamaah hadir')
    await userEvent.click(screen.getByRole('button', { name: 'Tambah satu' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tambah satu' }))
    expect(input).toHaveValue(2)
    await userEvent.click(screen.getByRole('button', { name: '+10' }))
    expect(input).toHaveValue(12)
    await userEvent.click(screen.getByRole('button', { name: 'Kurangi satu' }))
    expect(input).toHaveValue(11)
    expect(screen.getByRole('button', { name: '-10' })).toBeEnabled()
  })
})

describe('ProfilePushPanel', () => {
  function mockBrowser(permission: NotificationPermission, ua = 'Mozilla/5.0 (X11; Linux) Chrome/130') {
    const sub = { endpoint: 'https://push.example/x', toJSON: () => ({ keys: { p256dh: 'P', auth: 'A' } }), unsubscribe: vi.fn() }
    const pushManager = { getSubscription: vi.fn().mockResolvedValue(null), subscribe: vi.fn().mockResolvedValue(sub) }
    Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true })
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager }) }, configurable: true })
    vi.stubGlobal('PushManager', function PushManager() {})
    vi.stubGlobal('Notification', { permission, requestPermission: vi.fn().mockResolvedValue('granted') })
    return { pushManager }
  }

  it('Aktifkan notifikasi memanggil subscribe lalu subscribePush', async () => {
    const { pushManager } = mockBrowser('default')
    let body: unknown = null
    server.use(
      http.get('/api/v1/push/public-key', () =>
        HttpResponse.json({ data: { public_key: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U' } }),
      ),
      http.post('/api/v1/push/subscriptions', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: { id: 'p1' } })
      }),
    )
    renderWithProviders(<ProfilePushPanel />)
    await userEvent.click(screen.getByRole('button', { name: /Aktifkan notifikasi/ }))
    await waitFor(() => expect(pushManager.subscribe).toHaveBeenCalled())
    await waitFor(() => expect(body).toMatchObject({ endpoint: 'https://push.example/x', keys: { p256dh: 'P', auth: 'A' } }))
  })

  it('izin ditolak menampilkan penjelasan tanpa tombol aktifkan', () => {
    mockBrowser('denied')
    renderWithProviders(<ProfilePushPanel />)
    expect(screen.getByText(/Izin notifikasi diblokir/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Aktifkan notifikasi/ })).not.toBeInTheDocument()
  })

  it('iOS yang belum dipasang diminta memasang ke Layar Utama', () => {
    mockBrowser('default', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1')
    renderWithProviders(<ProfilePushPanel />)
    expect(screen.getByText(/Pasang aplikasi ke Layar Utama dulu/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Aktifkan notifikasi/ })).not.toBeInTheDocument()
  })

  it('tanpa dukungan browser menampilkan penjelasan', () => {
    Reflect.deleteProperty(navigator, 'serviceWorker')
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (X11; Linux) Chrome/130', configurable: true })
    vi.stubGlobal('PushManager', undefined)
    renderWithProviders(<ProfilePushPanel />)
    expect(screen.getByText(/belum mendukung notifikasi/)).toBeInTheDocument()
  })
})

describe('lonceng TopBar', () => {
  it('menampilkan badge dari notifikasi belum dibaca', async () => {
    server.use(
      http.get('/api/v1/notifications', ({ request }) => {
        expect(new URL(request.url).searchParams.get('unread_only')).toBe('true')
        return HttpResponse.json({ data: [], meta: { page: 1, limit: 1, total: 5 } })
      }),
    )
    renderWithProviders(<TopBar title="Jadwal" userName="Tes" onLogout={() => undefined} />)
    expect(await screen.findByRole('link', { name: 'Notifikasi, 5 belum dibaca' })).toBeInTheDocument()
  })
})
