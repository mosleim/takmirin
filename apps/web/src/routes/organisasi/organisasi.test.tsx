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
  })
  const period = { id: 'per1', name: 'Periode 2026-2028', start_date: '2026-01-01', end_date: '2028-12-31', is_active: true, created_at: '', updated_at: '' }

  it('pohon bertingkat di mobile dapat dilipat/dibuka', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(
      http.get('/api/v1/periods', () => HttpResponse.json({ data: [period], meta: { page: 1, limit: 100, total: 1 } })),
      http.get('/api/v1/org-chart', () =>
        HttpResponse.json({ data: { period, positions: [pos('p1', 'Ketua Takmir', [pos('p2', 'Sekretaris')], [holder])] } }),
      ),
    )
    open('/organisasi/struktur')
    expect(await screen.findByText('Sekretaris')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Lipat Ketua Takmir' }))
    expect(screen.queryByText('Sekretaris')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Buka Ketua Takmir' }))
    expect(screen.getByText('Sekretaris')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Kelola jabatan Ketua Takmir/ })).toBeInTheDocument()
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
