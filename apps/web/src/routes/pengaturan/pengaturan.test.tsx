import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppLayout } from '@/components/layout/AppLayout'
import { queryClient } from '@/lib/guards'
import { renderRoutes } from '@/test/render'
import { meFor, server } from '@/test/server'
import { routes } from './routes'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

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
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => {
  vi.unstubAllGlobals()
  toast.success.mockReset()
  toast.error.mockReset()
})

const settings = (extra = {}) => ({
  data: {
    enabled_modules: ['masjid'],
    kop_lines: ['MASJID AL-HIKMAH', 'Jl. Melati No. 7'],
    kop_show_logo: true,
    letter_number_format: '{NOMOR:3}/{KODE}/{ORG}/{TAHUN}',
    letter_number_reset: 'yearly',
    letter_number_scope: 'global',
    logo_file_id: null,
    logo_url: null,
    masjid_cash_public: false,
    public_site_enabled: true,
    ramadan_ranges: [],
    timezone: 'Asia/Jakarta',
    updated_at: '2026-12-01T00:00:00Z',
    ...extra,
  },
})
const list = (data: unknown[]) => ({ data, meta: { page: 1, limit: 20, total: data.length } })
const open = (route: string, role: Parameters<typeof meFor>[0] = 'super_admin', modules: ('masjid')[] = ['masjid']) => {
  server.use(http.get('/api/v1/auth/me', () => HttpResponse.json(meFor(role, modules))))
  return renderRoutes([{ element: <AppLayout />, children: routes }], { route })
}

describe('hub /pengaturan', () => {
  it('super_admin melihat semua kartu; sekretaris hanya Situs Publik', async () => {
    const { unmount } = open('/pengaturan')
    const main = () => within(screen.getByRole('main'))
    await screen.findByRole('main')
    expect(await main().findByRole('link', { name: /Pengguna/ })).toBeInTheDocument()
    expect(main().getAllByRole('link')).toHaveLength(7) // 6 kartu + tautan situs publik
    unmount()
    open('/pengaturan', 'sekretaris')
    await screen.findByRole('main')
    expect(await main().findByRole('link', { name: /Situs Publik/ })).toBeInTheDocument()
    expect(main().queryByRole('link', { name: /Pengguna/ })).toBeNull()
  })
})

describe('/pengaturan/profil dan /pengaturan/kop', () => {
  const org = (extra = {}) => ({
    data: {
      id: 'org-1', kind: 'masjid', slug: 'al-hikmah', name: 'Masjid Al-Hikmah', short_name: 'AHK',
      address: null, phone: null, email: null, website: null, logo_url: null,
      created_at: '2026-01-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...extra,
    },
  })

  it('profil: validasi email, simpan mengirim null untuk kolom kosong dan menginvalidasi sesi', async () => {
    let body: Record<string, unknown> | undefined
    let meCalls = 0
    server.use(
      http.get('/api/v1/auth/me', () => {
        meCalls++
        return HttpResponse.json(meFor('super_admin'))
      }),
      http.get('/api/v1/organization', () => HttpResponse.json(org())),
      http.patch('/api/v1/organization', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(org({ address: 'Jl. Melati 7', updated_at: '2026-12-02T00:00:00Z' }))
      }),
    )
    renderRoutes([{ element: <AppLayout />, children: routes }], { route: '/pengaturan/profil' })
    const save = await screen.findByRole('button', { name: 'Simpan perubahan' })
    expect(save).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Email'), 'salah')
    await userEvent.type(screen.getByLabelText('Alamat'), 'Jl. Melati 7')
    await userEvent.click(save)
    expect(await screen.findByText('Format email tidak valid')).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Email'))
    await userEvent.click(save)
    await waitFor(() => expect(body).toEqual({ name: 'Masjid Al-Hikmah', short_name: 'AHK', address: 'Jl. Melati 7', phone: null, email: null, website: null }))
    await waitFor(() => expect(meCalls).toBeGreaterThan(1))
    expect(screen.getByLabelText(/Ambil foto/)).toBeInTheDocument()
  })

  it('kop: pratinjau mengikuti isian; maksimal 5 baris', async () => {
    server.use(http.get('/api/v1/organization/settings', () => HttpResponse.json(settings())))
    open('/pengaturan/kop')
    const preview = await screen.findByLabelText('Pratinjau kop surat')
    expect(within(preview).getByText('MASJID AL-HIKMAH')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Baris 2'), ' RT 02')
    expect(within(preview).getByText('Jl. Melati No. 7 RT 02')).toBeInTheDocument()
    for (let i = 0; i < 3; i++) await userEvent.click(screen.getByRole('button', { name: 'Tambah baris' }))
    expect(screen.getByRole('button', { name: 'Tambah baris' })).toBeDisabled()
    expect(screen.getAllByRole('button', { name: /Hapus baris/ })).toHaveLength(5)
  })
})

describe('/pengaturan/penomoran', () => {
  it('contoh nomor langsung: token cepat memperbarui pratinjau setelah debounce; peringatan tampil', async () => {
    const formats: string[] = []
    server.use(
      http.get('/api/v1/organization/settings', () => HttpResponse.json(settings())),
      http.post('/api/v1/organization/settings/numbering-preview', async ({ request }) => {
        const body = (await request.json()) as { letter_number_format: string }
        formats.push(body.letter_number_format)
        return HttpResponse.json({ data: { number: `PRATINJAU[${body.letter_number_format}]` } })
      }),
    )
    open('/pengaturan/penomoran')
    expect(await screen.findByText('Perubahan tidak mengubah nomor yang sudah terbit.')).toBeInTheDocument()
    expect(await screen.findByTestId('numbering-preview')).toHaveTextContent('PRATINJAU[{NOMOR:3}/{KODE}/{ORG}/{TAHUN}]')
    await userEvent.click(screen.getByRole('button', { name: /Sisipkan Bulan romawi/ }))
    await waitFor(() =>
      expect(screen.getByTestId('numbering-preview')).toHaveTextContent('{TAHUN}{BULAN_ROMAWI}]'),
    )
    // debounce: hanya format awal dan format akhir yang dikirim
    expect(formats).toHaveLength(2)
  })

  it('menyimpan lewat tombol di bilah bawah', async () => {
    let patched: Record<string, unknown> | undefined
    server.use(
      http.get('/api/v1/organization/settings', () => HttpResponse.json(settings())),
      http.post('/api/v1/organization/settings/numbering-preview', () => HttpResponse.json({ data: { number: '001/UM' } })),
      http.patch('/api/v1/organization/settings', async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(settings({ letter_number_reset: 'monthly' }))
      }),
    )
    open('/pengaturan/penomoran')
    const save = await screen.findByRole('button', { name: 'Simpan penomoran' })
    expect(save).toBeDisabled()
    await userEvent.selectOptions(screen.getByLabelText('Atur ulang urutan'), 'monthly')
    await userEvent.click(save)
    await waitFor(() => expect(patched?.letter_number_reset).toBe('monthly'))
    expect(patched?.letter_number_format).toBe('{NOMOR:3}/{KODE}/{ORG}/{TAHUN}')
  })
})

describe('/pengaturan/modul', () => {
  it('menonaktifkan masjid: konfirmasi, panggil mutasi, tab Jadwal hilang dari BottomNav', async () => {
    let enabled = true
    let put: unknown
    server.use(
      http.get('/api/v1/auth/me', () => HttpResponse.json(meFor('super_admin', enabled ? ['masjid'] : []))),
      http.get('/api/v1/organization/settings', () => HttpResponse.json(settings({ enabled_modules: enabled ? ['masjid'] : [] }))),
      http.get('/api/v1/organization/modules', () => HttpResponse.json(list([{ key: 'masjid', name: 'Masjid', enabled }]))),
      http.put('/api/v1/organization/modules/masjid', async ({ request }) => {
        put = await request.json()
        enabled = false
        return HttpResponse.json({ data: { key: 'masjid', name: 'Masjid', enabled } })
      }),
    )
    renderRoutes([{ element: <AppLayout />, children: routes }], { route: '/pengaturan/modul' })
    const bottom = await screen.findByRole('navigation', { name: 'Navigasi utama' })
    await waitFor(() => expect(within(bottom).getAllByRole('link')).toHaveLength(5))
    expect(within(bottom).getByRole('link', { name: 'Jadwal' })).toBeInTheDocument()

    // saklar laporan kas publik muncul saat masjid ON
    expect(await screen.findByRole('switch', { name: /Laporan kas dapat dilihat publik/ })).toBeInTheDocument()

    await userEvent.click(await screen.findByRole('switch', { name: /Modul Masjid/ }))
    const dlg = await screen.findByRole('dialog', { name: /Nonaktifkan modul Masjid/ })
    expect(dlg).toHaveTextContent('Data tidak dihapus')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Ya, nonaktifkan' }))

    await waitFor(() => expect(put).toEqual({ enabled: false }))
    await waitFor(() => expect(within(bottom).getAllByRole('link')).toHaveLength(4))
    expect(within(bottom).queryByRole('link', { name: 'Jadwal' })).toBeNull()
    await waitFor(() => expect(screen.queryByRole('switch', { name: /Laporan kas/ })).toBeNull())
  })
})

describe('/pengaturan/pengguna', () => {
  const user = (id: string, extra = {}) => ({
    id,
    email: `${id}@alhikmah.test`,
    full_name: `Pengguna ${id}`,
    has_signature: false,
    is_active: true,
    last_login_at: null,
    member_id: null,
    role: 'anggota',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...extra,
  })

  it('tambah pengguna: validasi sandi, lalu kirim data', async () => {
    let created: Record<string, unknown> | undefined
    server.use(
      http.get('/api/v1/users', () => HttpResponse.json(list([user('user-1', { role: 'super_admin' })]))),
      http.post('/api/v1/users', async ({ request }) => {
        created = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: user('baru') }, { status: 201 })
      }),
    )
    open('/pengaturan/pengguna')
    await screen.findByText('Pengguna user-1')
    await userEvent.click(screen.getByRole('button', { name: 'Tambah pengguna' }))
    const dlg = await screen.findByRole('dialog', { name: 'Tambah pengguna' })
    await userEvent.type(within(dlg).getByLabelText(/Nama lengkap/), 'Siti Aminah')
    await userEvent.type(within(dlg).getByLabelText(/Email/), 'siti@alhikmah.test')
    await userEvent.type(within(dlg).getByLabelText(/Kata sandi awal/), 'pendek')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }))
    expect(await within(dlg).findByText('Sandi minimal 8 karakter')).toBeInTheDocument()
    expect(created).toBeUndefined()
    await userEvent.type(within(dlg).getByLabelText(/Kata sandi awal/), 'an123')
    await userEvent.selectOptions(within(dlg).getByLabelText(/Peran/), 'bendahara')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }))
    await waitFor(() =>
      expect(created).toEqual({ email: 'siti@alhikmah.test', full_name: 'Siti Aminah', role: 'bendahara', password: 'pendekan123' }),
    )
  })

  it('akun sendiri tidak bisa dihapus/dinonaktifkan; reset sandi menampilkan sandi sementara sekali', async () => {
    server.use(
      http.get('/api/v1/users', () =>
        HttpResponse.json(list([user('user-1', { role: 'super_admin' }), user('u2')])),
      ),
      http.post('/api/v1/users/u2/reset-password', () => HttpResponse.json({ data: { temporary_password: 'Sementara-9xK' } })),
    )
    open('/pengaturan/pengguna')
    await userEvent.click(await screen.findByRole('button', { name: /Pengguna user-1/ }))
    let sheet = await screen.findByRole('dialog', { name: 'Pengguna user-1' })
    expect(within(sheet).queryByRole('button', { name: 'Hapus pengguna' })).toBeNull()
    expect(within(sheet).getByText(/Ini akun Anda/)).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Ubah data & peran' }))
    const form = await screen.findByRole('dialog', { name: 'Ubah pengguna' })
    expect(within(form).getByRole('switch', { name: /Akun aktif/ })).toBeDisabled()
    expect(within(form).getByLabelText(/Peran/)).toBeDisabled()
    await userEvent.click(within(form).getByRole('button', { name: 'Batal' }))

    await userEvent.click(await screen.findByRole('button', { name: /Pengguna u2/ }))
    sheet = await screen.findByRole('dialog', { name: 'Pengguna u2' })
    expect(within(sheet).getByRole('button', { name: 'Hapus pengguna' })).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Reset kata sandi' }))
    const temp = await screen.findByRole('dialog', { name: 'Sandi sementara' })
    expect(within(temp).getByLabelText('Sandi sementara')).toHaveTextContent('Sementara-9xK')
    expect(within(temp).getByText(/hanya ditampilkan sekali/)).toBeInTheDocument()
  })
})

describe('/pengaturan/situs', () => {
  const page = (id: string, extra = {}) => ({
    id,
    slug: id,
    title: `Halaman ${id}`,
    content_md: '## Isi',
    is_published: true,
    show_in_nav: true,
    sort_order: 0,
    published_at: '2026-12-01T00:00:00Z',
    created_by: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...extra,
  })

  it('daftar: draf berlabel; naik/turun menomori ulang dan mengirim hanya yang berubah', async () => {
    const patches: { url: string; body: unknown }[] = []
    server.use(
      http.get('/api/v1/pages', () => HttpResponse.json(list([page('a'), page('b', { is_published: false })]))),
      http.patch('/api/v1/pages/:id', async ({ request, params }) => {
        patches.push({ url: String(params.id), body: await request.json() })
        return HttpResponse.json({ data: page(String(params.id)) })
      }),
    )
    open('/pengaturan/situs')
    await screen.findByText('Halaman a')
    expect(screen.getByText('Draf')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Naikkan Halaman a' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Naikkan Halaman b' }))
    await waitFor(() => expect(patches).toHaveLength(1)) // urutan baru [b, a]: b sudah 0 (tidak dikirim), hanya a menjadi 1
    expect(patches[0]).toEqual({ url: 'a', body: { sort_order: 1 } })
  })

  it('editor: slug otomatis dari judul, pratinjau Markdown aman, simpan sebagai draf', async () => {
    let created: Record<string, unknown> | undefined
    server.use(
      http.post('/api/v1/pages', async ({ request }) => {
        created = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: page('baru') }, { status: 201 })
      }),
      http.get('/api/v1/pages', () => HttpResponse.json(list([]))),
    )
    open('/pengaturan/situs/baru')
    await userEvent.type(await screen.findByLabelText(/Judul halaman/), 'Tentang Kami Kita!')
    expect(screen.getByLabelText(/Alamat halaman/)).toHaveValue('tentang-kami-kita')
    await userEvent.type(screen.getByLabelText(/Isi \(Markdown\)/), '## Sejarah{enter}<script>x</script>')
    await userEvent.click(screen.getByRole('tab', { name: 'Pratinjau' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Sejarah' })).toBeInTheDocument()
    expect(document.querySelector('script')).toBeNull()
    await userEvent.click(screen.getByRole('tab', { name: 'Tulis' }))
    await userEvent.click(screen.getByRole('button', { name: 'Simpan sebagai draf' }))
    await waitFor(() => expect(created).toMatchObject({ title: 'Tentang Kami Kita!', slug: 'tentang-kami-kita', is_published: false }))
  })

  it('editor menolak slug yang dicadangkan sistem', async () => {
    open('/pengaturan/situs/baru')
    await userEvent.type(await screen.findByLabelText(/Judul halaman/), 'Struktur')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan sebagai draf' }))
    expect(await screen.findByText('Slug ini dicadangkan sistem')).toBeInTheDocument()
  })
})
