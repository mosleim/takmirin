import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { MemoryRouter } from 'react-router'
import { App } from '../App'
import { VerifyPage } from './VerifyPage'

const URL_VERIFY = 'https://api.example.test/api/v1/public/signup/verify'
const DEAD =
  'Tautan tidak berlaku. Bila organisasi Anda sudah aktif, langsung buka alamatnya untuk masuk.'
const FORGOT =
  'Lupa kata sandi, atau bukan Anda yang mengisi formulir pendaftaran? Daftar lagi dengan email dan alamat yang sama.'
const NETWORK = 'Tidak bisa menghubungi server. Coba lagi.'
const GENERAL = 'Verifikasi tidak bisa diproses. Coba lagi.'
const SERVER = 'Terjadi kesalahan di server. Coba kirim lagi.'
const LOGIN = 'https://masjid-al-hikmah.example.test/login'

const server = setupServer()
let posts: unknown[] = []
/** Jawaban POST berikutnya; bawaan sukses. */
let reply: () => Response | Promise<Response>
const ok = () => HttpResponse.json({ data: { slug: 'masjid-al-hikmah', login_url: LOGIN } })

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
beforeEach(() => {
  posts = []
  reply = ok
  server.use(
    http.post(URL_VERIFY, async ({ request }) => {
      posts.push(await request.json())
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

const password = () => screen.getByLabelText('Kata sandi')
const button = () => screen.getByRole('button', { name: /^(Aktifkan organisasi|Mengaktifkan)/ })

function setup(query = '?token=x') {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[`/verifikasi${query}`]}>
      <VerifyPage />
    </MemoryRouter>,
  )
  return user
}

async function send() {
  const user = setup()
  await user.type(password(), 'sandi-panjang-sekali')
  await user.click(button())
  return user
}

it('rute /verifikasi menampilkan halaman verifikasi', () => {
  window.history.pushState({}, '', '/verifikasi?token=x')
  render(<App />)
  expect(password()).toBeInTheDocument()
  window.history.pushState({}, '', '/')
})

it('membuka tautan belum memanggil API; kirim setelah tombol ditekan', async () => {
  const user = setup()
  expect(password()).toHaveAttribute('type', 'password')
  expect(password()).toHaveAttribute('autocomplete', 'current-password')
  expect(password()).toHaveAccessibleDescription('Kata sandi yang Anda isi saat mendaftar.')
  await delay(50)
  expect(posts).toHaveLength(0)
  await user.type(password(), ' sandi apa adanya ')
  await user.click(button())
  await screen.findByRole('link', { name: 'Masuk' })
  expect(posts).toEqual([{ token: 'x', password: ' sandi apa adanya ' }])
})

it('sukses menampilkan alamat organisasi dan tombol Masuk', async () => {
  await send()
  expect(await screen.findByRole('heading', { name: 'Organisasi sudah aktif' })).toHaveFocus()
  expect(screen.getByText('masjid-al-hikmah.example.test')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', LOGIN)
  expect(screen.queryByLabelText('Kata sandi')).not.toBeInTheDocument()
})

it('sandi kosong ditolak tanpa permintaan', async () => {
  const user = setup()
  await user.click(button())
  expect(password()).toHaveAccessibleDescription(/Kata sandi wajib diisi/)
  expect(password()).toHaveFocus()
  expect(posts).toHaveLength(0)
})

it('klik ganda hanya satu permintaan', async () => {
  reply = async () => {
    await delay(50)
    return ok()
  }
  const user = setup()
  await user.type(password(), 'sandi-panjang-sekali')
  await user.dblClick(button())
  fireEvent.submit(password().closest('form')!)
  await screen.findByRole('link', { name: 'Masuk' })
  expect(posts).toHaveLength(1)
})

it('sandi tidak cocok tampil di isian beserta petunjuk, lalu bisa dicoba lagi', async () => {
  reply = problem(422, { errors: [{ field: 'password', message: 'Kata sandi tidak cocok' }] })
  const user = await send()
  expect(await screen.findByText(FORGOT)).toBeInTheDocument()
  expect(password()).toHaveAttribute('aria-invalid', 'true')
  expect(password()).toHaveAccessibleDescription(/Kata sandi tidak cocok/)
  expect(password()).toHaveAccessibleDescription(new RegExp(FORGOT.replace('?', '\\?')))
  expect(password()).toHaveFocus()

  reply = ok
  await user.clear(password())
  await user.type(password(), 'sandi-yang-benar')
  await user.click(button())
  expect(await screen.findByRole('link', { name: 'Masuk' })).toBeInTheDocument()
  expect(posts).toHaveLength(2)
})

it.each([
  ['gagal jaringan', () => HttpResponse.error(), NETWORK],
  ['502 proxy berbentuk HTML', () => new HttpResponse('<h1>Bad gateway</h1>', { status: 502 }), SERVER],
  ['429', problem(429, { detail: 'Terlalu banyak percobaan verifikasi.' }), 'Terlalu banyak percobaan verifikasi.'],
  ['422 tanpa errors', problem(422, { detail: 'request body has an error' }), GENERAL],
  ['422 field lain', problem(422, { errors: [{ field: 'body', message: 'bad body' }] }), GENERAL],
  ['500', problem(500, { detail: 'internal server error' }), SERVER],
])('%s: pesan tampil dan bisa dicoba lagi', async (_name, response, message) => {
  reply = response
  const user = await send()
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(screen.queryByText(/request body|internal server|bad body|Bad gateway/)).not.toBeInTheDocument()
  expect(screen.queryByText(FORGOT)).not.toBeInTheDocument()
  expect(password()).toHaveValue('sandi-panjang-sekali')
  expect(button()).toBeEnabled()

  reply = ok
  await user.click(button())
  expect(await screen.findByRole('link', { name: 'Masuk' })).toBeInTheDocument()
  expect(posts).toHaveLength(2)
})

it.each([
  ['tanpa token', ''],
  ['token kosong', '?token='],
  ['token 201 karakter', `?token=${'a'.repeat(201)}`],
])('%s: tautan tidak berlaku tanpa formulir', async (_name, query) => {
  setup(query)
  expect(screen.getByText(DEAD)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Daftar lagi' })).toHaveAttribute('href', '/')
  expect(screen.queryByLabelText('Kata sandi')).not.toBeInTheDocument()
  await delay(20)
  expect(posts).toHaveLength(0)
})

it('token 200 karakter masih diterima', () => {
  setup(`?token=${'a'.repeat(200)}`)
  expect(password()).toBeInTheDocument()
})

it('409 INVALID_STATE: tautan tidak berlaku', async () => {
  reply = problem(409, { code: 'INVALID_STATE', detail: 'pesan server' })
  await send()
  expect(await screen.findByText(DEAD)).toHaveFocus()
  expect(screen.getByRole('link', { name: 'Daftar lagi' })).toHaveAttribute('href', '/')
  expect(screen.queryByLabelText('Kata sandi')).not.toBeInTheDocument()
})

it('409 CONFLICT: tampilkan detail server dan jalan untuk daftar lagi', async () => {
  reply = problem(409, { code: 'CONFLICT', detail: 'Alamat keburu dipakai organisasi lain.' })
  await send()
  expect(await screen.findByText('Alamat keburu dipakai organisasi lain.')).toHaveFocus()
  expect(screen.getByRole('link', { name: 'Daftar lagi' })).toHaveAttribute('href', '/')
  expect(screen.queryByText(DEAD)).not.toBeInTheDocument()
})

it('galat sandi diumumkan saat mengirim dengan Enter', async () => {
  const user = setup()
  await user.type(password(), '{Enter}')
  expect(screen.getByRole('alert')).toHaveTextContent('Kata sandi wajib diisi')
  reply = problem(422, { errors: [{ field: 'password', message: 'Kata sandi tidak cocok' }] })
  await user.type(password(), 'salah-sekali-ini{Enter}')
  expect(await screen.findByText('Kata sandi tidak cocok')).toHaveAttribute('role', 'alert')
})

it.each([400, 403, 404])('%i: tidak menyuruh mencoba lagi', async (status) => {
  reply = problem(status, { detail: 'pesan server' })
  await send()
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Verifikasi tidak bisa dilakukan. Hubungi pengelola layanan ini.')
  expect(alert).not.toHaveTextContent(/coba/i)
})
