import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SafeMarkdown } from '@/components/publik/SafeMarkdown'
import { queryClient } from '@/lib/guards'
import { renderRoutes, renderWithProviders } from '@/test/render'
import { server, unauthorized } from '@/test/server'
import { buildPublicRoutes } from './routes'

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
beforeEach(() => queryClient.clear())
afterEach(() => vi.unstubAllGlobals())

const site = (extra = {}) => ({
  data: {
    org: {
      name: 'Masjid Al-Hikmah',
      short_name: 'AHK',
      slug: 'al-hikmah',
      kind: 'masjid',
      address: 'Jl. Melati No. 7, Sleman',
      phone: '0274 123456',
      email: 'info@alhikmah.test',
      website: null,
      logo_url: null,
    },
    enabled_modules: [],
    masjid_cash_public: false,
    nav: [
      { slug: '', title: 'Beranda' },
      { slug: 'tentang', title: 'Tentang Kami' },
      { slug: 'struktur', title: 'Struktur' },
    ],
    pages: [{ slug: 'tentang', title: 'Tentang Kami' }],
    ...extra,
  },
})
const notFound = () =>
  HttpResponse.json(
    { type: 'about:blank', title: 'Not found', status: 404, code: 'NOT_FOUND', detail: 'Tidak ditemukan' },
    { status: 404 },
  )
const open = (route: string) => renderRoutes(buildPublicRoutes([]), { route })

describe('situs publik (tanpa sesi)', () => {
  beforeEach(() => {
    server.use(
      http.get('/api/v1/auth/me', unauthorized),
      http.get('/api/v1/public/al-hikmah/site', () => HttpResponse.json(site())),
    )
  })

  it('beranda: hero, kontak, tautan halaman, dan "Masuk pengurus"; tanpa memanggil sesi', async () => {
    open('/p/al-hikmah')
    expect(await screen.findByRole('heading', { level: 1, name: 'Masjid Al-Hikmah' })).toBeInTheDocument()
    const main = within(screen.getByRole('main'))
    expect(main.getByRole('link', { name: 'Struktur pengurus' })).toHaveAttribute('href', '/p/al-hikmah/struktur')
    expect(main.getByRole('link', { name: 'Tentang Kami' })).toHaveAttribute('href', '/p/al-hikmah/tentang')
    expect(main.getByRole('link', { name: '0274 123456' })).toHaveAttribute('href', 'tel:0274123456')
    expect(screen.getByRole('link', { name: 'Masuk pengurus' })).toHaveAttribute('href', '/login')
    await waitFor(() => expect(document.title).toBe('Masjid Al-Hikmah'))
  })

  it('menu: tombol membuka drawer navigasi dari getPublicSite.nav dan menutup setelah memilih', async () => {
    server.use(
      http.get('/api/v1/public/al-hikmah/org-chart', () =>
        HttpResponse.json({ data: { period_name: '2025-2028', positions: [] } }),
      ),
    )
    open('/p/al-hikmah')
    await screen.findByRole('heading', { level: 1, name: 'Masjid Al-Hikmah' })
    await userEvent.click(screen.getByRole('button', { name: 'Buka menu' }))
    const drawer = await screen.findByRole('dialog', { name: 'Menu' })
    const nav = within(drawer).getByRole('navigation', { name: 'Menu situs (seluler)' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Beranda', 'Tentang Kami', 'Struktur'])
    await userEvent.click(within(nav).getByRole('link', { name: 'Struktur' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Struktur pengurus' })).toBeInTheDocument()
  })

  it('halaman: isi Markdown dirender dan <script>/onerror/javascript: tidak dieksekusi', async () => {
    const w = window as unknown as { hacked?: number }
    delete w.hacked
    server.use(
      http.get('/api/v1/public/al-hikmah/pages/tentang', () =>
        HttpResponse.json({
          data: {
            slug: 'tentang',
            title: 'Tentang Kami',
            published_at: '2026-12-01T03:00:00Z',
            content_md: '## Sejarah\n\nBerdiri tahun 1990.\n\n<script>window.hacked=1</script>\n\n<img src=x onerror="window.hacked=1">\n\n[klik](javascript:window.hacked=1)',
          },
        }),
      ),
    )
    open('/p/al-hikmah/tentang')
    expect(await screen.findByRole('heading', { level: 1, name: 'Tentang Kami' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Sejarah' })).toBeInTheDocument()
    expect(document.querySelector('script')).toBeNull()
    expect(document.querySelector('img[onerror]')).toBeNull()
    expect(document.querySelector('[href^="javascript"]')).toBeNull()
    expect(w.hacked).toBeUndefined()
  })

  it('halaman draf/tidak ada: 404 publik', async () => {
    server.use(http.get('/api/v1/public/al-hikmah/pages/draf', notFound))
    open('/p/al-hikmah/draf')
    expect(await screen.findByRole('heading', { name: 'Halaman tidak ditemukan' })).toBeInTheDocument()
  })

  it('orgSlug tidak ada: 404 publik tanpa header situs', async () => {
    server.use(http.get('/api/v1/public/xx/site', notFound))
    open('/p/xx')
    expect(await screen.findByRole('heading', { name: 'Situs tidak ditemukan' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Buka menu' })).toBeNull()
  })

  it('struktur: pohon jabatan tanpa kontak pribadi', async () => {
    server.use(
      http.get('/api/v1/public/al-hikmah/org-chart', () =>
        HttpResponse.json({
          data: {
            period_name: '2025-2028',
            positions: [
              {
                id: 'p1',
                title: 'Ketua Takmir',
                sort_order: 1,
                holders: [{ full_name: 'H. Ahmad Fauzi', photo_url: null }],
                children: [{ id: 'p2', title: 'Sekretaris', sort_order: 1, holders: [], children: [] }],
              },
            ],
          },
        }),
      ),
    )
    open('/p/al-hikmah/struktur')
    expect(await screen.findByText('H. Ahmad Fauzi')).toBeInTheDocument()
    expect(screen.getByText('Periode 2025-2028')).toBeInTheDocument()
    expect(screen.getAllByTestId('public-position')).toHaveLength(2)
    expect(screen.getByText('Belum ada pemegang jabatan')).toBeInTheDocument()
  })
})

describe('struktur publik berkelompok', () => {
  const holder = (full_name: string, note = '') => ({ full_name, photo_url: null, note })
  const node = (id: string, title: string, category: string, holders: object[] = [], children: object[] = []) => ({
    id,
    title,
    category,
    sort_order: 1,
    holders,
    children,
  })
  const chart = (positions: object[]) =>
    server.use(
      http.get('/api/v1/public/al-hikmah/org-chart', () =>
        HttpResponse.json({ data: { period_name: '2025-2028', positions } }),
      ),
    )
  const three = [
    node('d1', 'Pembina', 'dewan', [holder('Nama Kembar', 'Ketua RW 01'), holder('Nama Kembar', 'Ketua RW 02')]),
    node(
      'h1',
      'Ketua',
      'harian',
      [holder('Budi Contoh')],
      [node('h2', 'Sekretaris', 'harian'), node('s1', 'Seksi Dakwah', 'seksi')],
    ),
  ]
  const desktop = () =>
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: true,
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))

  beforeEach(() => {
    server.use(
      http.get('/api/v1/auth/me', unauthorized),
      http.get('/api/v1/public/al-hikmah/site', () => HttpResponse.json(site())),
    )
  })

  it('ponsel: judul kelompok, nomor, keterangan, tanpa chip dan tombol kelola; nama kembar aman', async () => {
    const errors = vi.spyOn(console, 'error')
    chart(three)
    open('/p/al-hikmah/struktur')
    expect(await screen.findByText('Ketua RW 01')).toBeInTheDocument()
    expect(screen.getByText('Ketua RW 02')).toBeInTheDocument()
    for (const name of ['Dewan', 'Pengurus harian', 'Seksi'])
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument()
    expect(screen.getByText('2.')).toBeInTheDocument()
    expect(screen.getAllByTestId('public-position')).toHaveLength(4)
    expect(screen.queryByRole('button', { name: /Kelola/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Semua' })).toBeNull()
    expect(screen.queryByText(/Garis utuh/)).toBeNull()
    expect(errors.mock.calls.flat().join(' ')).not.toMatch(/same key|unique "key"/)
    errors.mockRestore()
  })

  it('desktop: tiga blok bagan dan keterangan garis', async () => {
    desktop()
    chart(three)
    open('/p/al-hikmah/struktur')
    expect(await screen.findByText('Garis utuh: komando. Garis putus-putus: nasihat.')).toBeInTheDocument()
    const block = (name: string) => within(screen.getByRole('list', { name }))
    expect(block('Dewan').getByText('Pembina')).toBeInTheDocument()
    expect(block('Pengurus harian').getByText('Sekretaris')).toBeInTheDocument()
    expect(block('Seksi').getByText('Seksi Dakwah')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Kelola/ })).toBeNull()
  })

  it('desktop hanya pengurus harian: tanpa keterangan garis', async () => {
    desktop()
    chart([node('h1', 'Ketua', 'harian')])
    open('/p/al-hikmah/struktur')
    expect(await screen.findByText('Ketua')).toBeInTheDocument()
    expect(screen.queryByText(/Garis utuh/)).toBeNull()
  })
})

describe('SafeMarkdown', () => {
  it('membuang <script>, atribut event, dan URL javascript:; mempertahankan format aman', () => {
    renderWithProviders(
      <SafeMarkdown
        source={[
          '# Judul',
          '',
          '**tebal** dan [tautan](https://contoh.id)',
          '',
          '<script>alert(1)</script>',
          '',
          '<img src=x onerror="alert(1)">',
          '',
          '[x](javascript:alert(1))',
          '',
          '![gambar](javascript:alert(2))',
          '',
          '| a | b |',
          '|---|---|',
          '| 1 | 2 |',
        ].join('\n')}
      />,
    )
    expect(document.querySelector('script')).toBeNull()
    expect(document.querySelector('[onerror]')).toBeNull()
    expect(document.querySelector('a[href^="javascript"]')).toBeNull()
    expect(document.querySelector('img[src^="javascript"]')).toBeNull()
    // h1 di dalam isi diturunkan menjadi h2 (halaman sudah punya h1)
    expect(screen.getByRole('heading', { level: 2, name: 'Judul' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getByText('tebal').tagName).toBe('STRONG')
    const link = screen.getByRole('link', { name: 'tautan' })
    expect(link).toHaveAttribute('href', 'https://contoh.id')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(screen.getByRole('table')).toBeInTheDocument()
  })
})
