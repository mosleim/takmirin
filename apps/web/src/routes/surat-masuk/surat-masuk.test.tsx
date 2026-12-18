import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SuratTabs } from '@/components/surat/SuratTabs'
import { queryClient } from '@/lib/guards'
import { mockMe, server } from '@/test/server'
import { renderRoutes, renderWithProviders } from '@/test/render'
import { routes } from './routes'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

function mockMedia(md: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('1024') ? md : q.includes('768') ? md : false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}
beforeEach(() => queryClient.clear())
afterEach(() => vi.unstubAllGlobals())

const letter = (i: number, extra = {}) => ({
  id: `l${i}`,
  agenda_no: `SM-2026-000${i}`,
  letter_number: `00${i}/UM/2026`,
  sender: `Pengirim ${i}`,
  subject: `Perihal surat ${i}`,
  letter_date: '2026-03-01',
  received_date: '2026-03-02',
  category: 'undangan',
  summary: 'Ringkasan isi surat',
  status: 'baru',
  attachments: [],
  created_by: null,
  created_at: '2026-03-02T00:00:00Z',
  updated_at: '2026-03-02T00:00:00Z',
  ...extra,
})
const disposition = (extra = {}) => ({
  id: 'd1',
  letter_in_id: 'l1',
  letter_subject: 'Perihal surat 1',
  from_user_id: 'u-ketua',
  from_user_name: 'H. Ahmad',
  to_user_id: 'user-1',
  to_user_name: 'Tes bendahara',
  instruction: 'Mohon hadir mewakili takmir',
  priority: 'segera',
  due_date: '2026-04-01',
  status: 'pending',
  completed_at: null,
  note: null,
  created_at: '2026-03-03T01:00:00Z',
  updated_at: '2026-03-03T01:00:00Z',
  ...extra,
})
const list = (data: unknown[]) => ({ data, meta: { page: 1, limit: 20, total: data.length } })

function mockList(items = [letter(1), letter(2)]) {
  let lastUrl = ''
  server.use(
    http.get('/api/v1/letters-in', ({ request }) => {
      lastUrl = request.url
      return HttpResponse.json(list(items))
    }),
    http.get('/api/v1/dispositions/mine', () => HttpResponse.json(list([disposition()]))),
  )
  return () => new URL(lastUrl).searchParams
}

const open = (route: string) => renderRoutes(routes, { route })

describe('SuratTabs', () => {
  it('tab sesuai izin', async () => {
    mockMe('sekretaris')
    renderWithProviders(<SuratTabs active="masuk" />)
    expect(await screen.findByRole('tab', { name: 'Masuk' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Keluar' })).toBeInTheDocument()
  })
  it('tanpa izin surat tidak menampilkan tab', async () => {
    mockMe('anggota')
    renderWithProviders(<SuratTabs active="masuk" />)
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('tab')).toBeNull()
  })
})

describe('/surat/masuk', () => {
  it('kartu di 360 px; filter status & kategori tersimpan di URL dan dikirim ke API', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const params = mockList()
    const { router } = open('/surat/masuk')
    expect(await screen.findByText('Perihal surat 1')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText('1 menunggu tindakan Anda')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Diproses' }))
    await userEvent.click(screen.getByRole('button', { name: 'Undangan' }))
    await waitFor(() => expect(router.state.location.search).toContain('status=diproses'))
    expect(router.state.location.search).toContain('category=undangan')
    // keduanya ditunggu: permintaan berfilter lengkap baru tiba setelah render ulang (flaky di bawah beban bila tidak ditunggu)
    await waitFor(() => {
      expect(params().get('status')).toBe('diproses')
      expect(params().get('category')).toBe('undangan')
    })
  })

  it('rentang tanggal lewat sheet tersimpan di URL', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const params = mockList()
    const { router } = open('/surat/masuk')
    await screen.findByText('Perihal surat 1')
    await userEvent.click(screen.getByRole('button', { name: /Rentang tanggal/ }))
    await userEvent.type(await screen.findByLabelText('Dari tanggal'), '2026-03-01')
    await userEvent.type(screen.getByLabelText('Sampai tanggal'), '2026-03-31')
    await userEvent.click(screen.getByRole('button', { name: 'Terapkan' }))
    await waitFor(() => expect(router.state.location.search).toContain('from=2026-03-01'))
    await waitFor(() => expect(params().get('to')).toBe('2026-03-31'))
  })

  it('tabel di 1024 px', async () => {
    mockMedia(true)
    mockMe('sekretaris')
    mockList()
    open('/surat/masuk')
    const table = await screen.findByRole('table')
    expect(within(table).getByText('SM-2026-0001')).toBeInTheDocument()
  })

  it('keadaan kosong dan galat', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockList([])
    open('/surat/masuk')
    expect(await screen.findByText('Belum ada surat masuk')).toBeInTheDocument()
  })

  it('galat server menampilkan ErrorState', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(
      http.get('/api/v1/letters-in', () =>
        HttpResponse.json({ code: 'INTERNAL', detail: 'Gagal' }, { status: 500 }),
      ),
      http.get('/api/v1/dispositions/mine', () => HttpResponse.json(list([]))),
    )
    open('/surat/masuk')
    expect(await screen.findByRole('button', { name: /Coba lagi/ })).toBeInTheDocument()
  })

  it('bendahara hanya membaca: tanpa tombol catat', async () => {
    mockMedia(false)
    mockMe('bendahara')
    mockList()
    open('/surat/masuk')
    await screen.findByText('Perihal surat 1')
    expect(screen.queryByRole('button', { name: /Catat surat masuk/ })).toBeNull()
  })

  it('anggota tanpa izin dialihkan ke /403', async () => {
    mockMedia(false)
    mockMe('anggota')
    const { router } = open('/surat/masuk')
    await waitFor(() => expect(router.state.location.pathname).toBe('/403'))
  })

  it('?tab=disposisi menampilkan disposisi saya', async () => {
    mockMedia(false)
    mockMe('bendahara')
    mockList()
    open('/surat/masuk?tab=disposisi')
    expect(await screen.findByText('Mohon hadir mewakili takmir')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Disposisi untuk saya' })).toBeInTheDocument()
  })
})

describe('/surat/masuk/baru', () => {
  it('validasi, lalu simpan dan unggah lampiran satu per satu', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    document.cookie = 'csrf_token=t; path=/'
    let body: Record<string, unknown> = {}
    const uploaded: string[] = []
    server.use(
      http.post('/api/v1/letters-in', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: letter(7) }, { status: 201 })
      }),
      http.post('/api/v1/letters-in/l7/attachments', async ({ request }) => {
        uploaded.push(request.headers.get('content-type') ?? '')
        return HttpResponse.json({ data: letter(7) }, { status: 201 })
      }),
      http.get('/api/v1/letters-in/l7', () => HttpResponse.json({ data: letter(7) })),
      http.get('/api/v1/letters-in/l7/dispositions', () => HttpResponse.json(list([]))),
    )
    const { router } = open('/surat/masuk/baru')
    await userEvent.click(await screen.findByRole('button', { name: 'Simpan surat' }))
    expect(await screen.findByText('Pengirim wajib diisi')).toBeInTheDocument()
    expect(screen.getByText('Perihal wajib diisi')).toBeInTheDocument()

    // tombol kamera memakai capture="environment"
    const camera = document.querySelector('input[capture="environment"]') as HTMLInputElement
    expect(camera).not.toBeNull()
    await userEvent.upload(camera, new File(['x'], 'foto-surat.jpg', { type: 'image/jpeg' }))
    const picker = document.querySelector('input[multiple]') as HTMLInputElement
    await userEvent.upload(picker, new File(['y'], 'undangan.pdf', { type: 'application/pdf' }))
    expect(screen.getByText('foto-surat.jpg')).toBeInTheDocument()
    expect(screen.getByText('undangan.pdf')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText(/Pengirim/), 'Kemenag Kota')
    await userEvent.type(screen.getByLabelText(/Perihal/), 'Undangan rapat')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan surat' }))
    await waitFor(() => expect(body.sender).toBe('Kemenag Kota'))
    expect(body.letter_number).toBeNull()
    await waitFor(() => expect(uploaded).toHaveLength(2))
    expect(uploaded.every((c) => c.includes('multipart/form-data; boundary='))).toBe(true)
    await waitFor(() => expect(router.state.location.pathname).toBe('/surat/masuk/l7'))
  })

  it('berkas bukan pdf/gambar ditolak', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    open('/surat/masuk/baru')
    await screen.findByRole('button', { name: 'Simpan surat' })
    const picker = document.querySelector('input[multiple]') as HTMLInputElement
    await userEvent.upload(picker, new File(['z'], 'a.exe', { type: 'application/x-msdownload' }), {
      applyAccept: false,
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('hanya PDF, JPG, atau PNG')
  })

  it('bendahara tidak boleh membuka form (403)', async () => {
    mockMedia(false)
    mockMe('bendahara')
    const { router } = open('/surat/masuk/baru')
    await waitFor(() => expect(router.state.location.pathname).toBe('/403'))
  })
})

describe('/surat/masuk/:id', () => {
  const detail = (extra = {}) =>
    letter(1, {
      attachments: [
        {
          id: 'f1',
          original_name: 'foto-surat.jpg',
          mime_type: 'image/jpeg',
          size_bytes: 2048,
          purpose: 'letter_attachment',
          is_public: false,
          url: '/api/v1/files/f1',
          created_at: '2026-03-02T00:00:00Z',
        },
      ],
      ...extra,
    })

  it('pengelola: disposisikan surat (cari penerima, instruksi, prioritas)', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    document.cookie = 'csrf_token=t; path=/'
    let body: Record<string, unknown> = {}
    server.use(
      http.get('/api/v1/letters-in/l1', () => HttpResponse.json({ data: detail() })),
      http.get('/api/v1/letters-in/l1/dispositions', () => HttpResponse.json(list([]))),
      http.get('/api/v1/signers/candidates', () =>
        HttpResponse.json(
          list([
            { user_id: 'u-ketua', full_name: 'H. Ahmad', role: 'ketua', has_signature: false },
          ]),
        ),
      ),
      http.post('/api/v1/letters-in/l1/dispositions', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: disposition() }, { status: 201 })
      }),
    )
    open('/surat/masuk/l1')
    expect(await screen.findByTestId('letter-subject')).toHaveTextContent('Perihal surat 1')
    expect(screen.getByText('foto-surat.jpg')).toBeInTheDocument()
    expect(screen.getByText('Belum ada disposisi')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Disposisikan/ }))
    await userEvent.click(await screen.findByRole('button', { name: /H. Ahmad/ }))
    await userEvent.type(screen.getByLabelText(/Instruksi/), 'Mohon ditindaklanjuti')
    await userEvent.selectOptions(screen.getByLabelText(/Prioritas/), 'penting')
    await userEvent.click(screen.getByRole('button', { name: 'Kirim disposisi' }))
    await waitFor(() => expect(body.to_user_id).toBe('u-ketua'))
    expect(body).toMatchObject({
      instruction: 'Mohon ditindaklanjuti',
      priority: 'penting',
      due_date: null,
    })
  })

  it('pengelola: ubah status hanya satu langkah', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    document.cookie = 'csrf_token=t; path=/'
    let body: Record<string, unknown> = {}
    server.use(
      http.get('/api/v1/letters-in/l1', () => HttpResponse.json({ data: detail() })),
      http.get('/api/v1/letters-in/l1/dispositions', () => HttpResponse.json(list([]))),
      http.patch('/api/v1/letters-in/l1/status', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: detail({ status: 'diproses' }) })
      }),
    )
    open('/surat/masuk/l1')
    await screen.findByTestId('letter-subject')
    await userEvent.click(screen.getByRole('button', { name: /Kelola/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Ubah status' }))
    expect(await screen.findByRole('radio', { name: /Selesai/ })).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: /Diproses/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Simpan status' }))
    await waitFor(() => expect(body.status).toBe('diproses'))
  })

  it('penerima: tandai dibaca dengan catatan; tanpa tombol pengelola', async () => {
    mockMedia(false)
    mockMe('bendahara')
    document.cookie = 'csrf_token=t; path=/'
    let body: Record<string, unknown> = {}
    server.use(
      http.get('/api/v1/letters-in/l1', () =>
        HttpResponse.json({ data: detail({ status: 'didisposisi' }) }),
      ),
      http.get('/api/v1/letters-in/l1/dispositions', () =>
        HttpResponse.json(list([disposition()])),
      ),
      http.patch('/api/v1/dispositions/d1', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: disposition({ status: 'dibaca' }) })
      }),
    )
    open('/surat/masuk/l1')
    expect(await screen.findByText('Untuk Anda')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Disposisikan/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Kelola/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Tandai dibaca' }))
    await userEvent.type(await screen.findByLabelText('Catatan'), 'Siap hadir')
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Tandai dibaca' }))
    await waitFor(() => expect(body).toEqual({ status: 'dibaca', note: 'Siap hadir' }))
  })

  it('surat tidak ditemukan menampilkan galat dengan coba lagi', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(
      http.get('/api/v1/letters-in/zzz', () =>
        HttpResponse.json({ code: 'NOT_FOUND', detail: 'Tidak ada' }, { status: 404 }),
      ),
      http.get('/api/v1/letters-in/zzz/dispositions', () => HttpResponse.json(list([]))),
    )
    open('/surat/masuk/zzz')
    expect(await screen.findByText('Surat tidak dapat dimuat')).toBeInTheDocument()
  })
})
