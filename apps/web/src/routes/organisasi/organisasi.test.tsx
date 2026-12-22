import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockMe, server } from '@/test/server'
import { renderRoutes } from '@/test/render'
import { routes } from './routes'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

function mockMedia(md: boolean, lg = md) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('1024') ? lg : q.includes('768') ? md : false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}
afterEach(() => vi.unstubAllGlobals())

const member = (i: number, extra = {}) => ({
  id: `m${i}`,
  full_name: `Anggota ${i}`,
  member_no: `AHK-000${i}`,
  phone: '0812345678',
  photo_url: null,
  status: 'active',
  gender: 'L',
  positions: i === 1 ? [{ position_id: 'p1', title: 'Ketua Takmir' }] : [],
  ...extra,
})

function mockMembers(items = [member(1), member(2)]) {
  let lastUrl = ''
  server.use(
    http.get('/api/v1/members', ({ request }) => {
      lastUrl = request.url
      return HttpResponse.json({ data: items, meta: { page: 1, limit: 20, total: items.length } })
    }),
  )
  return () => lastUrl
}

const open = (route: string) => renderRoutes(routes, { route })

describe('/organisasi/anggota', () => {
  it('kartu di 360 px dan filter status tersimpan di URL', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const url = mockMembers()
    const { router } = open('/organisasi/anggota')
    expect(await screen.findByText('Anggota 1')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText('Ketua Takmir')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Nonaktif' }))
    await waitFor(() => expect(router.state.location.search).toContain('status=inactive'))
    await waitFor(() => expect(new URL(url()).searchParams.get('status')).toBe('inactive'))
  })

  it('tabel di 1024 px', async () => {
    mockMedia(true)
    mockMe('sekretaris')
    mockMembers()
    open('/organisasi/anggota')
    const table = await screen.findByRole('table')
    expect(within(table).getByText('AHK-0001')).toBeInTheDocument()
  })

  it('keadaan kosong dan galat', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockMembers([])
    open('/organisasi/anggota')
    expect(await screen.findByText('Belum ada anggota')).toBeInTheDocument()
  })

  it('role anggota: tanpa tombol aksi', async () => {
    mockMedia(false)
    mockMe('anggota')
    mockMembers()
    open('/organisasi/anggota')
    await screen.findByText('Anggota 1')
    expect(screen.queryByRole('button', { name: /Tambah anggota/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Impor CSV/ })).toBeNull()
  })

  it('form tambah: validasi nama wajib, lalu simpan', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockMembers()
    let body: Record<string, unknown> = {}
    document.cookie = 'csrf_token=t; path=/'
    server.use(
      http.post('/api/v1/members', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: member(9, { full_name: 'Budi' }) }, { status: 201 })
      }),
      http.get('/api/v1/members/m9', () => HttpResponse.json({ data: member(9, { full_name: 'Budi' }) })),
    )
    open('/organisasi/anggota')
    await screen.findByText('Anggota 1')
    await userEvent.click(screen.getByRole('button', { name: /Tambah anggota/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Simpan' }))
    expect(await screen.findByText('Nama wajib diisi')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Nama lengkap/), 'Budi')
    await userEvent.type(screen.getByLabelText('Telepon'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan' }))
    expect(await screen.findByText(/Nomor telepon tidak valid/)).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Telepon'))
    await userEvent.click(screen.getByRole('button', { name: 'Simpan' }))
    await waitFor(() => expect(body.full_name).toBe('Budi'))
    expect(body.phone).toBeNull()
  })

  it('impor CSV: tiga langkah', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockMembers()
    document.cookie = 'csrf_token=t; path=/'
    server.use(
      http.post('/api/v1/members/import/preview', () =>
        HttpResponse.json({
          data: {
            total_rows: 3,
            valid_rows: 2,
            error_rows: 1,
            errors: [{ row: 3, messages: ['Email tidak valid'] }],
            sample: [],
            import_token: 'tok',
          },
        }),
      ),
      http.post('/api/v1/members/import/commit', () =>
        HttpResponse.json({ data: { created: 2, skipped: 1 } }),
      ),
    )
    open('/organisasi/anggota')
    await screen.findByText('Anggota 1')
    await userEvent.click(screen.getByRole('button', { name: /Impor CSV/ }))
    const input = document.querySelector('input[type=file]') as HTMLInputElement
    await userEvent.upload(input, new File(['a'], 'anggota.csv', { type: 'text/csv' }))
    await userEvent.click(screen.getByRole('button', { name: 'Lihat pratinjau' }))
    expect(await screen.findByText('Baris 3')).toBeInTheDocument()
    expect(screen.getByText('Email tidak valid')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Impor 2 anggota' }))
    expect(await screen.findByText('Impor selesai')).toBeInTheDocument()
    expect(screen.getByText(/2 anggota ditambahkan, 1 baris dilewati/)).toBeInTheDocument()
  })
})

describe('/organisasi/anggota/:id', () => {
  it('tab tersimpan di URL dan role anggota tanpa aksi', async () => {
    mockMedia(false)
    mockMe('anggota')
    server.use(
      http.get('/api/v1/members/m1', () =>
        HttpResponse.json({
          data: { id: 'm1', full_name: 'Anggota 1', photo_url: null, positions: [{ position_id: 'p1', title: 'Ketua Takmir' }] },
        }),
      ),
    )
    const { router } = open('/organisasi/anggota/m1')
    expect(await screen.findByTestId('member-name')).toHaveTextContent('Anggota 1')
    expect(screen.queryByRole('button', { name: /Ubah data/ })).toBeNull()
    await userEvent.click(screen.getByRole('tab', { name: 'Jabatan' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tab=jabatan'))
  })
})

describe('/organisasi/struktur', () => {
  const holder = { assignment_id: 'a1', member_id: 'm1', full_name: 'H. Ahmad', photo_url: null, start_date: '2026-01-01', end_date: null }
  const pos = (id: string, title: string, children: unknown[] = [], holders: unknown[] = []) => ({
    id, title, children, holders, parent_id: null, period_id: 'per1', sort_order: 0, description: null,
    category: 'harian',
  })
  const period = { id: 'per1', name: 'Periode 2026-2028', start_date: '2026-01-01', end_date: '2028-12-31', is_active: true, created_at: '', updated_at: '' }

  const chart = (positions: unknown[]) =>
    server.use(
      http.get('/api/v1/periods', () => HttpResponse.json({ data: [period], meta: { page: 1, limit: 100, total: 1 } })),
      http.get('/api/v1/org-chart', () => HttpResponse.json({ data: { period, positions } })),
    )
  const h = (n: number, full_name: string, note = '') => ({ ...holder, assignment_id: `a${n}`, member_id: `m${n}`, full_name, note })
  const node = (id: string, title: string, category: string, extra = {}) => ({ ...pos(id, title), category, ...extra })
  const three = [
    node('d1', 'Pelindung', 'dewan', { children: [node('d2', 'Pengawas', 'dewan')] }),
    node('p1', 'Ketua', 'harian', {
      sort_order: 1,
      holders: [h(1, 'H. Ahmad', 'Ketua RW 04')],
      children: [
        node('s1', 'Seksi Dakwah', 'seksi', { holders: [h(2, 'Budi Contoh'), h(3, 'Candra Contoh', 'Koordinator')] }),
        node('p2', 'Sekretaris', 'harian'),
      ],
    }),
    node('s2', 'Seksi Sarana', 'seksi', { sort_order: 2 }),
  ]
  const titles = () => screen.getAllByRole('heading', { level: 3 }).map((e) => e.textContent)

  it('semua harian: tanpa judul kelompok, chip, atau keterangan garis', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    chart([pos('p1', 'Ketua Takmir', [pos('p2', 'Sekretaris')], [holder])])
    open('/organisasi/struktur')
    expect(await screen.findByText('Sekretaris')).toBeInTheDocument()
    expect(titles()).toEqual(['Ketua Takmir', 'Sekretaris'])
    expect(screen.queryByRole('heading', { level: 2, name: 'Pengurus harian' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Semua' })).toBeNull()
    expect(screen.queryByText(/Garis utuh/)).toBeNull()
    // satu pemegang: tanpa nomor
    expect(screen.queryByText('1.')).toBeNull()
    expect(screen.getByRole('button', { name: /Kelola jabatan Ketua Takmir/ })).toBeInTheDocument()
  })

  it('ponsel: daftar berkelompok, chip saring, nomor, dan keterangan', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    chart(three)
    open('/organisasi/struktur')
    await screen.findByText('Seksi Dakwah')
    expect(screen.getAllByRole('heading', { level: 2 }).map((e) => e.textContent)).toEqual(['Dewan', 'Pengurus harian', 'Seksi'])
    expect(titles()).toEqual(['Pelindung', 'Pengawas', 'Ketua', 'Sekretaris', 'Seksi Dakwah', 'Seksi Sarana'])
    expect(screen.getByText('Ketua RW 04')).toBeInTheDocument()
    expect(screen.getByText('Koordinator')).toBeInTheDocument()
    expect(screen.getByText('1.')).toBeInTheDocument()
    expect(screen.getByText('2.')).toBeInTheDocument()

    const chips = within(screen.getByRole('group', { name: 'Saring kelompok' }))
    expect(chips.getAllByRole('button').map((b) => b.textContent)).toEqual(['Semua', 'Dewan', 'Harian', 'Seksi'])
    await userEvent.click(chips.getByRole('button', { name: 'Seksi' }))
    expect(titles()).toEqual(['Seksi Dakwah', 'Seksi Sarana'])
    await userEvent.click(chips.getByRole('button', { name: 'Harian' }))
    expect(titles()).toEqual(['Ketua', 'Sekretaris'])
    await userEvent.click(chips.getByRole('button', { name: 'Semua' }))
    expect(titles()).toHaveLength(6)
  })

  it('ponsel: kelompok kosong yang disaring diberi keterangan', async () => {
    mockMedia(false)
    mockMe('anggota')
    chart([node('s1', 'Seksi Dakwah', 'seksi')])
    open('/organisasi/struktur')
    await screen.findByText('Seksi Dakwah')
    await userEvent.click(screen.getByRole('button', { name: 'Dewan' }))
    expect(screen.getByText('Belum ada jabatan di kelompok ini.')).toBeInTheDocument()
  })

  it('desktop: tiga blok bagan dan keterangan garis', async () => {
    mockMedia(true)
    mockMe('sekretaris')
    chart(three)
    open('/organisasi/struktur')
    await screen.findByText('Seksi Dakwah')
    expect(screen.getByText('Garis utuh: komando. Garis putus-putus: nasihat.')).toBeInTheDocument()
    const block = (name: string) => within(screen.getByRole('list', { name }))
    expect(block('Dewan').getByText('Pengawas')).toBeInTheDocument()
    expect(block('Pengurus harian').getByText('Sekretaris')).toBeInTheDocument()
    expect(block('Pengurus harian').queryByText('Seksi Dakwah')).toBeNull()
    expect(block('Seksi').getByText('Seksi Dakwah')).toBeInTheDocument()
    expect(block('Seksi').getByText('Seksi Sarana')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Semua' })).toBeNull()
  })

  it('desktop tanpa dewan: tanpa keterangan garis', async () => {
    mockMedia(true)
    mockMe('sekretaris')
    chart([node('p1', 'Ketua', 'harian'), node('s1', 'Seksi Dakwah', 'seksi')])
    open('/organisasi/struktur')
    await screen.findByText('Seksi Dakwah')
    expect(screen.queryByText(/Garis utuh/)).toBeNull()
  })

  it('naik/turun memakai saudara sekelompok, termasuk seksi dari induk berbeda', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    document.cookie = 'csrf_token=t; path=/'
    chart(three)
    const sent: [string, unknown][] = []
    server.use(
      http.patch('/api/v1/positions/:id', async ({ request, params }) => {
        sent.push([params.id as string, await request.json()])
        return HttpResponse.json({ data: {} })
      }),
    )
    open('/organisasi/struktur')
    await screen.findByText('Seksi Dakwah')
    const manage = (t: string) => userEvent.click(screen.getByRole('button', { name: `Kelola jabatan ${t}` }))
    const item = (name: string) => screen.findByRole('button', { name })

    // Ketua satu-satunya akar harian walau akar lain (dewan, seksi) ada di sekitarnya
    await manage('Ketua')
    expect(await item('Naikkan urutan')).toBeDisabled()
    expect(await item('Turunkan urutan')).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Tutup' }))

    await manage('Seksi Sarana')
    expect(await item('Turunkan urutan')).toBeDisabled()
    await userEvent.click(await item('Naikkan urutan'))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent).toEqual([
      ['s2', { sort_order: 0 }],
      ['s1', { sort_order: 1 }],
    ])
  })

  it('jabatan baru ditaruh sesudah urutan terbesar di seluruh pohon', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    document.cookie = 'csrf_token=t; path=/'
    chart([node('p1', 'Ketua', 'harian', { children: [node('s1', 'Seksi Dakwah', 'seksi', { sort_order: 4 })] })])
    let body: Record<string, unknown> = {}
    server.use(
      http.post('/api/v1/positions', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )
    open('/organisasi/struktur')
    await userEvent.click(await screen.findByRole('button', { name: /Tambah jabatan/ }))
    await userEvent.type(await screen.findByLabelText(/Nama jabatan/), 'Seksi Sarana')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan' }))
    await waitFor(() => expect(body.sort_order).toBe(5))
  })

  it('periode di URL diteruskan ke API', async () => {
    mockMedia(false)
    mockMe('anggota')
    let pid: string | null = null
    server.use(
      http.get('/api/v1/periods', () => HttpResponse.json({ data: [period], meta: { page: 1, limit: 100, total: 1 } })),
      http.get('/api/v1/org-chart', ({ request }) => {
        pid = new URL(request.url).searchParams.get('period_id')
        return HttpResponse.json({ data: { period, positions: [] } })
      }),
    )
    open('/organisasi/struktur?periode=per1')
    expect(await screen.findByText('Belum ada jabatan')).toBeInTheDocument()
    expect(pid).toBe('per1')
    expect(screen.queryByRole('button', { name: /Tambah jabatan/ })).toBeNull()
  })
})

describe('/organisasi/periode', () => {
  it('daftar periode dengan aksi Jadikan aktif', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const p = (id: string, active: boolean) => ({ id, name: `Periode ${id}`, start_date: '2023-01-01', end_date: '2025-12-31', is_active: active, created_at: '', updated_at: '' })
    server.use(
      http.get('/api/v1/periods', () => HttpResponse.json({ data: [p('A', true), p('B', false)], meta: { page: 1, limit: 20, total: 2 } })),
    )
    open('/organisasi/periode')
    expect(await screen.findByText('Periode B')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Jadikan aktif/ })).toHaveLength(1)
  })
})

describe('/organisasi/struktur: kelola kelompok dan pemegang', () => {
  const period = { id: 'per1', name: 'Periode 2026-2028', start_date: '2026-01-01', end_date: '2028-12-31', is_active: true, created_at: '', updated_at: '' }
  const holder = (n: number, extra = {}) => ({
    assignment_id: `a${n}`, member_id: `m${n}`, full_name: `Anggota ${n}`, photo_url: null,
    start_date: '2026-01-01', end_date: null, note: '', sort_order: 0, ...extra,
  })
  const luar = (n: number, extra = {}) => holder(n, { member_id: null, full_name: `Ketua RW Contoh ${n}`, ...extra })

  type Sent = { method: string; path: string; body: Record<string, unknown> }

  async function setup(holders: unknown[] = [], category = 'harian') {
    mockMedia(false)
    mockMe('sekretaris')
    mockMembers()
    document.cookie = 'csrf_token=t; path=/'
    const sent: Sent[] = []
    const record = async ({ request }: { request: Request }) => {
      sent.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: (await request.json()) as Record<string, unknown>,
      })
      return HttpResponse.json({ data: {} }, { status: request.method === 'POST' ? 201 : 200 })
    }
    const position = {
      id: 'p1', title: 'Penasehat', category, children: [], holders, parent_id: null, period_id: 'per1', sort_order: 0, description: null,
    }
    server.use(
      http.get('/api/v1/periods', () => HttpResponse.json({ data: [period], meta: { page: 1, limit: 100, total: 1 } })),
      http.get('/api/v1/org-chart', () => HttpResponse.json({ data: { period, positions: [position] } })),
      http.post('/api/v1/positions', record),
      http.patch('/api/v1/positions/p1', record),
      http.post('/api/v1/positions/p1/assignments', record),
      http.patch('/api/v1/assignments/:id', record),
    )
    open('/organisasi/struktur')
    await screen.findByText('Penasehat')
    return sent
  }

  const manage = async (action: string) => {
    await userEvent.click(screen.getByRole('button', { name: 'Kelola jabatan Penasehat' }))
    await userEvent.click(await screen.findByRole('button', { name: action }))
  }
  const openHolders = () => manage('Tugaskan atau cabut pemegang')
  const row = (name: string) => screen.getByRole('listitem', { name })
  const assign = () => screen.getByRole('button', { name: 'Tetapkan' })

  it('jabatan baru: kelompok bawaan Pengurus harian, bisa diganti', async () => {
    const sent = await setup()
    await userEvent.click(screen.getByRole('button', { name: /Tambah jabatan/ }))
    const select = await screen.findByLabelText('Kelompok')
    expect(select).toHaveValue('harian')
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Dewan', 'Pengurus harian', 'Seksi'])
    await userEvent.selectOptions(select, 'seksi')
    await userEvent.type(screen.getByLabelText(/Nama jabatan/), 'Seksi Kebersihan')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan' }))
    await waitFor(() => expect(sent[0]?.body).toMatchObject({ title: 'Seksi Kebersihan', category: 'seksi', parent_id: null }))
  })

  it('anak jabatan memakai kelompok induk; ubah memakai kelompok jabatan', async () => {
    const sent = await setup([], 'dewan')
    await manage('Tambah jabatan di bawahnya')
    expect(await screen.findByLabelText('Kelompok')).toHaveValue('dewan')
    await userEvent.type(screen.getByLabelText(/Nama jabatan/), 'Anggota Dewan')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan' }))
    await waitFor(() => expect(sent[0]?.body).toMatchObject({ category: 'dewan', parent_id: 'p1' }))

    await manage('Ubah nama, kelompok, atau deskripsi')
    expect(await screen.findByLabelText('Kelompok')).toHaveValue('dewan')
    await userEvent.selectOptions(screen.getByLabelText('Kelompok'), 'harian')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan' }))
    await waitFor(() => expect(sent[1]).toMatchObject({ method: 'PATCH', body: { category: 'harian' } }))
  })

  it('jabatan luar: kirim holder_name tanpa member_id; urutan kosong tidak dikirim', async () => {
    const sent = await setup()
    await openHolders()
    expect(await screen.findByRole('button', { name: 'Anggota' })).toHaveAttribute('aria-pressed', 'true')
    // pilihan anggota tidak boleh ikut terkirim setelah pindah mode
    await userEvent.click(await screen.findByRole('button', { name: /^Anggota 1/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Jabatan luar' }))
    expect(screen.getByText(/tertulis di susunan tanpa membuat data anggota/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Cari anggota')).toBeNull()
    expect(assign()).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/Nama atau jabatan/), '   ')
    expect(assign()).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/Nama atau jabatan/), 'Camat Contoh ')
    await userEvent.type(screen.getByLabelText('Keterangan (opsional)'), ' Ketua RW 04 ')
    const start = screen.getByLabelText(/Tanggal mulai menjabat/)
    await userEvent.clear(start)
    await userEvent.type(start, '2026-02-01')
    await userEvent.click(assign())
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toEqual({ holder_name: 'Camat Contoh', note: 'Ketua RW 04', start_date: '2026-02-01' })
  })

  it('anggota: kirim member_id dan urutan; nilai di luar batas ditolak di form', async () => {
    const sent = await setup()
    await openHolders()
    await userEvent.click(await screen.findByRole('button', { name: /^Anggota 1/ }))
    await userEvent.type(screen.getByLabelText('Urutan'), '1.5')
    await userEvent.click(screen.getByLabelText('Keterangan (opsional)'))
    await userEvent.paste('x'.repeat(201))
    await userEvent.click(assign())
    expect(await screen.findByText('Isi angka bulat 0 sampai 100000')).toBeInTheDocument()
    expect(screen.getByText('Maksimal 200 karakter')).toBeInTheDocument()
    expect(sent).toHaveLength(0)
    await userEvent.clear(screen.getByLabelText('Urutan'))
    await userEvent.type(screen.getByLabelText('Urutan'), '3')
    await userEvent.clear(screen.getByLabelText('Keterangan (opsional)'))
    await userEvent.click(assign())
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toEqual({ member_id: 'm1', sort_order: 3, start_date: expect.any(String) })
  })

  it('galat 422 server tampil pada input nama', async () => {
    await setup()
    server.use(
      http.post('/api/v1/positions/p1/assignments', () =>
        HttpResponse.json(
          { status: 422, code: 'VALIDATION_ERROR', errors: [{ field: 'holder_name', message: 'Nama ditolak server' }] },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    await openHolders()
    await userEvent.click(await screen.findByRole('button', { name: 'Jabatan luar' }))
    await userEvent.type(screen.getByLabelText(/Nama atau jabatan/), 'Camat Contoh')
    await userEvent.click(assign())
    expect(await screen.findByText('Nama ditolak server')).toBeInTheDocument()
  })

  it('ubah pemegang: keterangan untuk anggota, nama hanya untuk jabatan luar', async () => {
    const sent = await setup([holder(1, { note: 'Ketua RW 01' }), luar(2)])
    await openHolders()
    expect(within(await screen.findByRole('listitem', { name: 'Anggota 1' })).getByText('Ketua RW 01')).toBeInTheDocument()

    await userEvent.click(within(row('Anggota 1')).getByRole('button', { name: 'Ubah Anggota 1' }))
    expect(within(row('Anggota 1')).queryByLabelText(/Nama atau jabatan/)).toBeNull()
    await userEvent.clear(within(row('Anggota 1')).getByLabelText('Keterangan (opsional)'))
    await userEvent.click(within(row('Anggota 1')).getByRole('button', { name: 'Simpan' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ path: '/api/v1/assignments/a1' })
    expect(sent[0].body).toEqual({ note: '' })

    const name = 'Ketua RW Contoh 2'
    await userEvent.click(within(row(name)).getByRole('button', { name: `Ubah ${name}` }))
    const input = within(row(name)).getByLabelText(/Nama atau jabatan/)
    await userEvent.clear(input)
    await userEvent.click(within(row(name)).getByRole('button', { name: 'Simpan' }))
    expect(await screen.findByText('Nama wajib diisi')).toBeInTheDocument()
    await userEvent.type(input, ' Camat Contoh ')
    await userEvent.type(within(row(name)).getByLabelText('Keterangan (opsional)'), 'Kecamatan')
    await userEvent.click(within(row(name)).getByRole('button', { name: 'Simpan' }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]).toMatchObject({ path: '/api/v1/assignments/a2' })
    expect(sent[1].body).toEqual({ holder_name: 'Camat Contoh', note: 'Kecamatan' })
  })

  it('naik/turun menulis urutan 1..n untuk baris yang berubah, juga saat semua 0', async () => {
    const sent = await setup([holder(1), holder(2), holder(3)])
    await openHolders()
    expect(await screen.findByRole('button', { name: 'Naikkan Anggota 1' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Turunkan Anggota 3' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Naikkan Anggota 2' }))
    await waitFor(() => expect(sent).toHaveLength(3))
    expect(sent.map((s) => [s.path.split('/').pop(), s.body])).toEqual([
      ['a2', { sort_order: 1 }],
      ['a1', { sort_order: 2 }],
      ['a3', { sort_order: 3 }],
    ])
  })

  it('turun hanya mem-PATCH baris yang urutannya berubah', async () => {
    const sent = await setup([1, 2, 3].map((n) => holder(n, { sort_order: n })))
    await openHolders()
    await userEvent.click(await screen.findByRole('button', { name: 'Turunkan Anggota 1' }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent.map((s) => [s.path.split('/').pop(), s.body])).toEqual([
      ['a2', { sort_order: 1 }],
      ['a1', { sort_order: 2 }],
    ])
  })
})
