import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { queryClient } from '@/lib/guards'
import { appRoutes } from '@/routes'
import { renderRoutes } from '@/test/render'
import { mockAnonymous, server } from '@/test/server'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const open = (route: string) => renderRoutes(appRoutes, { route, client: queryClient })
const config = (password_reset: boolean) =>
  server.use(http.get('/api/v1/auth/config', () => HttpResponse.json({ data: { password_reset } })))
const problem = (status: number, detail: string) =>
  HttpResponse.json({ type: 'about:blank', title: 'Galat', status, detail }, { status })

/** Pasang penangan reset-password; kembalikan body yang diterima. */
function mockReset(response: () => Response = () => new HttpResponse(null, { status: 204 })) {
  const bodies: unknown[] = []
  server.use(
    http.post('/api/v1/auth/reset-password', async ({ request }) => {
      bodies.push(await request.json())
      return response()
    }),
  )
  return bodies
}

async function submitPassword(password: string, confirm = password) {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Sandi baru'), password)
  await user.type(screen.getByLabelText('Ulangi sandi baru'), confirm)
  await user.click(screen.getByRole('button', { name: 'Simpan sandi baru' }))
}

const invalidLink = () => screen.findByRole('heading', { name: 'Tautan tidak berlaku' })
const requestNewLink = () => screen.getByRole('link', { name: 'Minta tautan baru' })

beforeEach(() => {
  queryClient.clear()
  toast.success.mockReset()
  toast.error.mockReset()
  mockAnonymous()
})

describe('tautan di halaman masuk', () => {
  it('tampil bila server bisa mengirim email', async () => {
    config(true)
    open('/login')
    expect(await screen.findByRole('link', { name: 'Lupa sandi?' })).toHaveAttribute('href', '/lupa-sandi')
  })

  it('tidak tampil bila lupa sandi mati', async () => {
    let asked = false
    server.use(
      http.get('/api/v1/auth/config', () => {
        asked = true
        return HttpResponse.json({ data: { password_reset: false } })
      }),
    )
    open('/login')
    expect(await screen.findByRole('button', { name: 'Masuk' })).toBeInTheDocument()
    await waitFor(() => expect(asked).toBe(true))
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.queryByRole('link', { name: 'Lupa sandi?' })).not.toBeInTheDocument()
  })
})

describe('/lupa-sandi', () => {
  async function submitEmail(email: string) {
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), email)
    await user.click(screen.getByRole('button', { name: 'Kirim tautan' }))
  }

  it('tanpa sesi: kirim email lalu tampil jawaban yang sama untuk semua alamat', async () => {
    let body: unknown
    server.use(
      http.post('/api/v1/auth/forgot-password', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: { ok: true } })
      }),
    )
    const { router } = open('/lupa-sandi')
    await submitEmail('budi@contoh.org')
    expect(await screen.findByText('Bila email itu terdaftar, tautan sudah kami kirim.')).toBeInTheDocument()
    expect(body).toEqual({ email: 'budi@contoh.org' })
    expect(router.state.location.pathname).toBe('/lupa-sandi')
  })

  it('email tidak valid ditolak di form', async () => {
    open('/lupa-sandi')
    await submitEmail('bukan-email')
    expect(await screen.findByText('Email tidak valid')).toBeInTheDocument()
  })

  it('429: pesan server tampil dan isian tetap ada', async () => {
    server.use(http.post('/api/v1/auth/forgot-password', () => problem(429, 'Terlalu banyak permintaan.')))
    open('/lupa-sandi')
    await submitEmail('budi@contoh.org')
    expect(await screen.findByRole('alert')).toHaveTextContent('Terlalu banyak permintaan.')
    expect(screen.getByLabelText('Email')).toHaveValue('budi@contoh.org')
  })

  it('host tanpa organisasi: halaman organisasi tidak ditemukan', async () => {
    server.use(
      http.get('/api/v1/public/default-site', () =>
        HttpResponse.json({ type: 'about:blank', status: 404, code: 'ORG_NOT_FOUND' }, { status: 404 }),
      ),
    )
    open('/lupa-sandi')
    expect(await screen.findByRole('heading', { name: 'Organisasi tidak ditemukan' })).toBeInTheDocument()
  })
})

describe('/atur-sandi', () => {
  it('tanpa token: tautan tidak berlaku', async () => {
    open('/atur-sandi')
    expect(await invalidLink()).toBeInTheDocument()
    expect(requestNewLink()).toHaveAttribute('href', '/lupa-sandi')
    expect(screen.queryByLabelText('Sandi baru')).not.toBeInTheDocument()
  })

  it('409: tautan tidak berlaku', async () => {
    mockReset(() => problem(409, 'Tautan tidak berlaku'))
    open('/atur-sandi?token=basi')
    await submitPassword('rahasia-panjang-1')
    expect(await invalidLink()).toBeInTheDocument()
    expect(requestNewLink()).toHaveAttribute('href', '/lupa-sandi')
  })

  it('token lebih dari 200 karakter (tautan rusak): langsung tidak berlaku', async () => {
    open(`/atur-sandi?token=${'a'.repeat(201)}`)
    expect(await invalidLink()).toBeInTheDocument()
    expect(screen.queryByLabelText('Sandi baru')).not.toBeInTheDocument()
  })

  it('token tepat 200 karakter masih boleh dicoba', async () => {
    open(`/atur-sandi?token=${'a'.repeat(200)}`)
    expect(await screen.findByLabelText('Sandi baru')).toBeInTheDocument()
  })

  it('422: pesan umum, rincian mentah dari server tidak tampil', async () => {
    // bentuk asli jawaban validator OpenAPI server: tanpa daftar errors
    mockReset(() =>
      HttpResponse.json(
        {
          status: 422,
          code: 'VALIDATION_ERROR',
          detail:
            'request body has an error: doesn\'t match schema #/components/schemas/ResetPasswordRequest: Error at "/token": maximum string length is 200',
        },
        { status: 422 },
      ),
    )
    open('/atur-sandi?token=abc')
    await submitPassword('rahasia-panjang-1')
    expect(await screen.findByRole('alert')).toHaveTextContent('Sandi belum bisa disimpan')
    expect(screen.queryByText(/request body|schema|maximum string/)).not.toBeInTheDocument()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('sandi kurang dari 12 karakter ditolak di form', async () => {
    const bodies = mockReset()
    open('/atur-sandi?token=abc')
    await submitPassword('pendek-11ch')
    expect(await screen.findByText('Sandi minimal 12 karakter')).toBeInTheDocument()
    expect(bodies).toHaveLength(0)
  })

  it('konfirmasi berbeda ditolak di form', async () => {
    const bodies = mockReset()
    open('/atur-sandi?token=abc')
    await submitPassword('rahasia-panjang-1', 'rahasia-panjang-2')
    expect(await screen.findByText('Konfirmasi sandi tidak sama')).toBeInTheDocument()
    expect(bodies).toHaveLength(0)
  })

  it('429: pesan server tampil, form tetap ada', async () => {
    mockReset(() => problem(429, 'Terlalu banyak percobaan.'))
    open('/atur-sandi?token=abc')
    await submitPassword('rahasia-panjang-1')
    expect(await screen.findByRole('alert')).toHaveTextContent('Terlalu banyak percobaan.')
    expect(screen.getByLabelText('Sandi baru')).toBeInTheDocument()
  })

  it('sukses: ke /login dengan toast', async () => {
    const bodies = mockReset()
    const { router } = open('/atur-sandi?token=abc')
    await submitPassword('rahasia-panjang-1')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(toast.success).toHaveBeenCalledWith('Sandi diperbarui')
    expect(bodies).toEqual([{ token: 'abc', password: 'rahasia-panjang-1' }])
  })
})
