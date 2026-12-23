import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { config } from '../config'
import { SignupForm } from './SignupForm'

const BASE = 'https://api.example.test/api/v1/public/signup'
const NETWORK = 'Tidak bisa menghubungi server. Coba lagi.'
const GENERAL = 'Pendaftaran tidak bisa diproses. Periksa isian lalu coba lagi.'
const SERVER = 'Terjadi kesalahan di server. Coba kirim lagi.'

const server = setupServer()
let checks: string[] = []
let posts: Record<string, unknown>[] = []

/** Jawaban POST berikutnya; bawaan sukses. */
let reply: () => Response | Promise<Response>

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
beforeEach(() => {
  checks = []
  posts = []
  reply = () => HttpResponse.json({ data: { ok: true } })
  server.use(
    http.get(`${BASE}/slug`, ({ request }) => {
      checks.push(new URL(request.url).searchParams.get('slug') ?? '')
      return HttpResponse.json({ data: { available: true } })
    }),
    http.post(BASE, async ({ request }) => {
      posts.push((await request.json()) as Record<string, unknown>)
      return reply()
    }),
  )
})
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

function problem(status: number, extra: Record<string, unknown> = {}) {
  return () =>
    HttpResponse.json(
      { type: 'about:blank', title: 'Galat', status, ...extra },
      { status, headers: { 'Content-Type': 'application/problem+json' } },
    )
}

const field = {
  orgName: () => screen.getByLabelText('Nama organisasi'),
  slug: () => screen.getByLabelText('Alamat'),
  fullName: () => screen.getByLabelText('Nama Anda'),
  email: () => screen.getByLabelText('Email'),
  password: () => screen.getByLabelText('Kata sandi'),
}
const submitButton = () => screen.getByRole('button', { name: /^(Daftar|Mengirim)/ })

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(field.orgName(), 'Masjid Al-Hikmah')
  await user.type(field.fullName(), 'Ahmad Fauzi')
  await user.type(field.email(), 'ahmad@example.test')
  await user.type(field.password(), 'sandi-panjang-sekali')
}

function setup() {
  const user = userEvent.setup()
  render(<SignupForm />)
  return user
}

async function send() {
  const user = setup()
  await fill(user)
  await user.click(submitButton())
  return user
}

function expectFilled() {
  expect(field.orgName()).toHaveValue('Masjid Al-Hikmah')
  expect(field.slug()).toHaveValue('masjid-al-hikmah')
  expect(field.fullName()).toHaveValue('Ahmad Fauzi')
  expect(field.email()).toHaveValue('ahmad@example.test')
  expect(field.password()).toHaveValue('sandi-panjang-sekali')
}

describe('isian', () => {
  it('menampilkan kolom, akhiran domain, dan batas sandi', () => {
    setup()
    for (const get of Object.values(field)) expect(get()).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Masjid' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Umum' })).not.toBeChecked()
    expect(screen.getByText('.example.test')).toBeInTheDocument()
    expect(screen.getByText('Minimal 12 karakter')).toBeInTheDocument()
  })

  it('alamat mengikuti nama organisasi sampai diubah manual', async () => {
    const user = setup()
    await user.type(field.orgName(), "Masjid Jum'at  Al-Hikmah!")
    expect(field.slug()).toHaveValue('masjid-jumat-al-hikmah')
    await user.clear(field.slug())
    await user.type(field.slug(), 'Al Hikmah')
    expect(field.slug()).toHaveValue('al-hikmah')
    await user.type(field.orgName(), ' Baru')
    expect(field.slug()).toHaveValue('al-hikmah')
  })

  it('alamat otomatis paling panjang 40 karakter tanpa hubung di ujung', async () => {
    const user = setup()
    await user.type(field.orgName(), `${'a'.repeat(39)} bcd`)
    expect(field.slug()).toHaveValue('a'.repeat(39))
  })

  it('isian yang melanggar kontrak ditolak di kolomnya tanpa permintaan', async () => {
    const user = setup()
    await user.click(submitButton())
    expect(field.orgName()).toHaveAccessibleDescription('Nama organisasi wajib diisi')
    expect(field.orgName()).toHaveFocus()
    expect(field.fullName()).toHaveAccessibleDescription('Nama Anda wajib diisi')
    expect(field.email()).toHaveAccessibleDescription('Email tidak valid')
    expect(field.password()).toHaveAccessibleDescription(/Minimal 12 karakter/)
    expect(field.password()).toHaveAttribute('aria-invalid', 'true')

    await user.type(field.orgName(), 'Kunjungi WWW.jahat.test')
    await user.type(field.fullName(), 'http://jahat.test')
    await user.type(field.slug(), '{Control>}a{/Control}ab')
    await user.type(field.email(), 'ahmad@tanpatitik')
    fireEvent.change(field.password(), { target: { value: 'a'.repeat(129) } })
    await user.click(submitButton())
    expect(field.orgName()).toHaveAccessibleDescription('Nama organisasi tidak boleh memuat tautan')
    expect(field.fullName()).toHaveAccessibleDescription('Nama Anda tidak boleh memuat tautan')
    expect(field.slug()).toHaveAccessibleDescription(/Alamat harus 3-40 karakter/)
    expect(field.email()).toHaveAccessibleDescription('Email tidak valid')
    expect(field.password()).toHaveAccessibleDescription(/Maksimal 128 karakter/)

    fireEvent.change(field.orgName(), { target: { value: 'a'.repeat(121) } })
    fireEvent.change(field.fullName(), { target: { value: 'a'.repeat(101) } })
    await user.click(submitButton())
    expect(field.orgName()).toHaveAccessibleDescription('Nama organisasi maksimal 120 karakter')
    expect(field.fullName()).toHaveAccessibleDescription('Nama Anda maksimal 100 karakter')
    expect(posts).toHaveLength(0)
  })
})

describe('panjang dan alamat', () => {
  it('batas panjang dihitung per karakter, bukan per unit UTF-16', async () => {
    const user = setup()
    await fill(user)
    fireEvent.change(field.orgName(), { target: { value: '\u{1F54C}'.repeat(120) } })
    fireEvent.change(field.slug(), { target: { value: 'masjid-emoji' } })
    fireEvent.change(field.fullName(), { target: { value: '\u{1F54C}'.repeat(100) } })
    fireEvent.change(field.password(), { target: { value: '\u{1F54C}'.repeat(128) } })
    await user.click(submitButton())
    expect(await screen.findByRole('heading', { name: 'Cek email Anda' })).toBeInTheDocument()
    expect(posts).toHaveLength(1)
  })

  it('spasi dan tanda hubung di tepi alamat dipangkas saat keluar dari kolom', async () => {
    const user = setup()
    await user.type(field.slug(), '  al hikmah  ')
    await user.tab()
    expect(field.slug()).toHaveValue('al-hikmah')
  })

  it('kirim dengan Enter dari kolom alamat juga memangkas tepinya', async () => {
    const user = setup()
    await fill(user)
    await user.clear(field.slug())
    await user.type(field.slug(), ' -al-hikmah- {Enter}')
    expect(await screen.findByRole('heading', { name: 'Cek email Anda' })).toBeInTheDocument()
    expect(posts[0].slug).toBe('al-hikmah')
  })

  it('akhiran domain ikut dibacakan pada kolom alamat', () => {
    setup()
    expect(field.slug()).toHaveAccessibleDescription('.example.test')
  })

  it('wadah status alamat sudah terpasang sebelum ada isinya', async () => {
    const user = setup()
    const live = document.getElementById('isian-slug-status')
    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(live).toBeEmptyDOMElement()
    await user.type(field.slug(), 'masjid-baru')
    expect(await screen.findByText('Alamat tersedia')).toBeInTheDocument()
    expect(document.getElementById('isian-slug-status')).toBe(live)
  })
})

describe('cek alamat', () => {
  it('ditunda 400 ms dan hanya menanyakan ketikan terakhir', async () => {
    const user = setup()
    await user.type(field.slug(), 'masjid-baru')
    await act(() => delay(250))
    expect(checks).toEqual([])
    expect(await screen.findByText('Alamat tersedia')).toBeInTheDocument()
    expect(checks).toEqual(['masjid-baru'])
  })

  it('tidak bertanya untuk bentuk alamat yang belum sah', async () => {
    const user = setup()
    await user.type(field.slug(), 'ab')
    await act(() => delay(500))
    expect(checks).toEqual([])
  })

  it('jawaban yang terlambat tidak menimpa hasil ketikan terbaru', async () => {
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    server.use(
      http.get(`${BASE}/slug`, async ({ request }) => {
        const slug = new URL(request.url).searchParams.get('slug') ?? ''
        checks.push(slug)
        if (slug !== 'lama') return HttpResponse.json({ data: { available: true } })
        await held
        return HttpResponse.json({ data: { available: false, reason: 'Jawaban usang' } })
      }),
    )
    const user = setup()
    await user.type(field.slug(), 'lama')
    await waitFor(() => expect(checks).toEqual(['lama']))
    await user.type(field.slug(), '-baru')
    expect(await screen.findByText('Alamat tersedia')).toBeInTheDocument()
    release()
    await act(() => delay(50))
    expect(screen.queryByText('Jawaban usang')).not.toBeInTheDocument()
    expect(screen.getByText('Alamat tersedia')).toBeInTheDocument()
  })

  it('alamat terpakai hanya saran: daftar tetap bisa dikirim', async () => {
    server.use(
      http.get(`${BASE}/slug`, () => HttpResponse.json({ data: { available: false, reason: 'Alamat sudah dipakai' } })),
    )
    const user = setup()
    await fill(user)
    expect(await screen.findByText('Alamat sudah dipakai')).toBeInTheDocument()
    expect(submitButton()).toBeEnabled()
    await user.click(submitButton())
    expect(await screen.findByRole('heading', { name: 'Cek email Anda' })).toBeInTheDocument()
  })

  it('cek yang gagal diam saja', async () => {
    server.use(http.get(`${BASE}/slug`, () => HttpResponse.error()))
    const user = setup()
    await user.type(field.slug(), 'masjid-baru')
    await act(() => delay(600))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText(/Memeriksa|tersedia/)).not.toBeInTheDocument()
  })
})

describe('kirim', () => {
  it('sukses mengirim isian dan menampilkan alamat email', async () => {
    const user = setup()
    await fill(user)
    await user.click(screen.getByRole('radio', { name: 'Umum' }))
    await user.click(submitButton())
    expect(await screen.findByRole('heading', { name: 'Cek email Anda' })).toHaveFocus()
    expect(screen.getByText('ahmad@example.test')).toBeInTheDocument()
    expect(posts).toEqual([
      {
        org_name: 'Masjid Al-Hikmah',
        org_kind: 'umum',
        slug: 'masjid-al-hikmah',
        full_name: 'Ahmad Fauzi',
        email: 'ahmad@example.test',
        password: 'sandi-panjang-sekali',
      },
    ])
  })

  it('klik ganda hanya satu permintaan', async () => {
    reply = async () => {
      await delay(50)
      return HttpResponse.json({ data: { ok: true } })
    }
    const user = setup()
    await fill(user)
    await user.dblClick(submitButton())
    fireEvent.submit(field.email().closest('form')!)
    expect(await screen.findByRole('heading', { name: 'Cek email Anda' })).toBeInTheDocument()
    expect(posts).toHaveLength(1)
  })

  it.each([
    ['gagal jaringan', () => HttpResponse.error(), NETWORK],
    ['429', problem(429, { detail: 'Terlalu banyak pendaftaran untuk email ini. Coba lagi nanti.' }), 'Terlalu banyak pendaftaran untuk email ini. Coba lagi nanti.'],
    ['422 tanpa errors', problem(422, { detail: 'request body has an error: doesn not match schema' }), GENERAL],
    ['422 dengan field tak dikenal', problem(422, { errors: [{ field: 'body', message: 'bad body' }] }), GENERAL],
    ['500', problem(500, { detail: 'internal server error' }), SERVER],
  ])('%s: pesan tampil, isian tetap, bisa dikirim ulang', async (_name, response, message) => {
    reply = response
    const user = await send()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByText(/schema|internal server|bad body/)).not.toBeInTheDocument()
    expectFilled()

    reply = () => HttpResponse.json({ data: { ok: true } })
    await user.click(submitButton())
    expect(await screen.findByRole('heading', { name: 'Cek email Anda' })).toBeInTheDocument()
    expect(posts).toHaveLength(2)
  })

  it.each([400, 403, 404])('%i: pendaftaran tidak tersedia, bukan salah isian', async (status) => {
    reply = problem(status, { detail: 'pesan server' })
    await send()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Pendaftaran sedang tidak tersedia. Coba lagi nanti.')
    expect(alert).not.toHaveTextContent(/isian|pesan server/)
    expectFilled()
  })

  it('409 tampil di kolom Alamat dan hilang saat alamat diubah', async () => {
    reply = problem(409, { detail: 'Alamat sudah dipakai' })
    const user = await send()
    await waitFor(() => expect(field.slug()).toHaveAttribute('aria-invalid', 'true'))
    expect(field.slug()).toHaveAccessibleDescription(/Alamat sudah dipakai/)
    expect(field.slug()).toHaveFocus()
    expectFilled()
    await user.type(field.slug(), '2')
    expect(field.slug()).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('422 dengan errors tampil di kolom masing-masing', async () => {
    reply = problem(422, {
      detail: 'Alamat ini tidak bisa dipakai',
      errors: [
        { field: 'slug', message: 'Alamat ini tidak bisa dipakai' },
        { field: 'email', message: 'Email tidak valid' },
      ],
    })
    await send()
    await waitFor(() => expect(field.email()).toHaveAttribute('aria-invalid', 'true'))
    expect(field.email()).toHaveAccessibleDescription('Email tidak valid')
    expect(field.slug()).toHaveAccessibleDescription(/Alamat ini tidak bisa dipakai/)
    expectFilled()
  })
})

describe('Turnstile', () => {
  type Options = Parameters<NonNullable<Window['turnstile']>['render']>[1]
  let options: Options
  const widget = {
    render: vi.fn((_el: HTMLElement, o: Options) => {
      options = o
      return 'widget-1'
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  }
  const script = () => document.querySelector<HTMLScriptElement>('script[src*="turnstile"]')

  beforeEach(() => {
    config.turnstileSiteKey = 'kunci-tes'
    vi.clearAllMocks()
  })
  afterEach(() => {
    config.turnstileSiteKey = ''
    delete window.turnstile
    script()?.remove()
  })

  it('tanpa site key tidak memuat skrip', () => {
    config.turnstileSiteKey = ''
    setup()
    expect(script()).toBeNull()
  })

  it('memuat skrip lalu memasang widget; token ikut terkirim', async () => {
    const user = setup()
    expect(script()?.src).toContain('https://challenges.cloudflare.com/turnstile/v0/api.js')
    window.turnstile = widget
    fireEvent.load(script()!)
    await waitFor(() => expect(widget.render).toHaveBeenCalledTimes(1))
    expect(options.sitekey).toBe('kunci-tes')

    await fill(user)
    await user.click(submitButton())
    expect(screen.getByText('Selesaikan verifikasi anti-bot dulu.')).toBeInTheDocument()
    expect(posts).toHaveLength(0)

    act(() => options.callback('token-1'))
    await user.click(submitButton())
    expect(await screen.findByRole('heading', { name: 'Cek email Anda' })).toBeInTheDocument()
    expect(posts[0].turnstile_token).toBe('token-1')
  })

  it.each([
    ['gagal jaringan', () => HttpResponse.error(), NETWORK],
    ['409', problem(409, { detail: 'Alamat sudah dipakai' }), 'Alamat sudah dipakai'],
    [
      '422 turnstile_token',
      problem(422, { errors: [{ field: 'turnstile_token', message: 'Verifikasi anti-bot gagal' }] }),
      'Verifikasi anti-bot gagal',
    ],
    ['500', problem(500), SERVER],
  ])('%s: widget direset dan token lama tidak dipakai lagi', async (_name, response, message) => {
    window.turnstile = widget
    reply = response
    const user = setup()
    await waitFor(() => expect(widget.render).toHaveBeenCalled())
    act(() => options.callback('token-1'))
    await fill(user)
    await user.click(submitButton())
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(widget.reset).toHaveBeenCalledWith('widget-1')

    await user.click(submitButton())
    expect(posts).toHaveLength(1)
    act(() => options.callback('token-2'))
    await user.click(submitButton())
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1].turnstile_token).toBe('token-2')
  })

  it('pesan anti-bot sebagai satu-satunya galat digulir ke layar', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    try {
      window.turnstile = widget
      const user = setup()
      await waitFor(() => expect(widget.render).toHaveBeenCalled())
      await fill(user)
      await user.click(submitButton())
      expect(screen.getByText('Selesaikan verifikasi anti-bot dulu.')).toBeInTheDocument()
      expect(scroll).toHaveBeenCalledWith({ block: 'center' })
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView
    }
  })

  it('skrip termuat tanpa window.turnstile: ada pesan dan bisa dicoba lagi', async () => {
    const user = setup()
    fireEvent.load(script()!)
    expect(await screen.findByText(/Verifikasi anti-bot tidak bisa dimuat/)).toBeInTheDocument()
    expect(script()).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Muat lagi' }))
    window.turnstile = widget
    fireEvent.load(script()!)
    await waitFor(() => expect(widget.render).toHaveBeenCalled())
  })

  it('skrip yang tidak pernah selesai dimuat: pesan setelah 15 detik', async () => {
    vi.useFakeTimers()
    try {
      setup()
      await act(() => vi.advanceTimersByTimeAsync(14_000))
      expect(screen.queryByText(/tidak bisa dimuat/)).not.toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(1_000))
      expect(screen.getByText(/Verifikasi anti-bot tidak bisa dimuat/)).toBeInTheDocument()
      expect(script()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('token kedaluwarsa tidak dikirim', async () => {
    window.turnstile = widget
    const user = setup()
    await waitFor(() => expect(widget.render).toHaveBeenCalled())
    act(() => options.callback('token-1'))
    act(() => options['expired-callback']())
    await fill(user)
    await user.click(submitButton())
    expect(posts).toHaveLength(0)
  })

  it('skrip gagal dimuat: ada pesan dan tombol muat ulang tanpa kehilangan isian', async () => {
    const user = setup()
    await fill(user)
    fireEvent.error(script()!)
    expect(await screen.findByText(/Verifikasi anti-bot tidak bisa dimuat/)).toBeInTheDocument()
    expect(script()).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Muat lagi' }))
    window.turnstile = widget
    fireEvent.load(script()!)
    await waitFor(() => expect(widget.render).toHaveBeenCalled())
    expectFilled()
  })
})
