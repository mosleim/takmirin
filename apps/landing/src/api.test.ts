import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { ApiError, checkSlug, createSignup, verifySignup, type SignupBody } from './api'
import { config } from './config'

const BASE = 'https://api.example.test/api/v1/public/signup'

const server = setupServer()
let requests: Request[] = []

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  server.events.on('request:start', ({ request }) => {
    requests.push(request.clone())
  })
})
afterEach(() => {
  server.resetHandlers()
  requests = []
  document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
})
afterAll(() => server.close())

const signup: SignupBody = {
  org_name: 'Masjid Contoh',
  org_kind: 'masjid',
  slug: 'masjid-contoh',
  full_name: 'Ahmad',
  email: 'ahmad@example.test',
  password: 'sandi-panjang-sekali',
}

function problem(status: number, extra: Record<string, unknown> = {}) {
  return HttpResponse.json(
    { type: 'about:blank', title: 'Galat', status, ...extra },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const err = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(ApiError)
  return err as ApiError
}

/** Permintaan lintas origin: tanpa cookie dan tanpa header CSRF. */
function expectPlainRequest(request: Request) {
  expect(request.credentials).toBe('omit')
  expect(request.headers.has('X-CSRF-Token')).toBe(false)
}

describe('checkSlug', () => {
  it('memanggil endpoint cek alamat dan mengembalikan data', async () => {
    document.cookie = 'csrf_token=abc'
    server.use(
      http.get(`${BASE}/slug`, () => HttpResponse.json({ data: { available: false, reason: 'Sudah dipakai' } })),
    )
    await expect(checkSlug('a b&c')).resolves.toEqual({ available: false, reason: 'Sudah dipakai' })
    expect(requests).toHaveLength(1)
    expect(requests[0].method).toBe('GET')
    expect(new URL(requests[0].url).searchParams.get('slug')).toBe('a b&c')
    expectPlainRequest(requests[0])
  })

  it('pembatalan diteruskan sebagai AbortError, bukan gagal jaringan', async () => {
    server.use(http.get(`${BASE}/slug`, () => HttpResponse.json({ data: { available: true } })))
    const controller = new AbortController()
    controller.abort()
    await expect(checkSlug('abc', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('createSignup', () => {
  it('mengirim isian sebagai JSON', async () => {
    document.cookie = 'csrf_token=abc'
    server.use(http.post(BASE, () => HttpResponse.json({ data: { ok: true } })))
    await expect(createSignup({ ...signup, turnstile_token: 'tok' })).resolves.toBeUndefined()
    expect(requests).toHaveLength(1)
    expect(requests[0].headers.get('Content-Type')).toBe('application/json')
    await expect(requests[0].json()).resolves.toEqual({ ...signup, turnstile_token: 'tok' })
    expectPlainRequest(requests[0])
  })

  it('jawaban 200 yang bukan JSON API tidak dianggap berhasil', async () => {
    server.use(http.post(BASE, () => HttpResponse.html('<!doctype html>')))
    const err = await failure(createSignup(signup))
    expect(err.status).toBe(200)
    expect(err.code).toBe('INTERNAL')
  })
})

describe('verifySignup', () => {
  it('mengirim token dan kata sandi, mengembalikan alamat organisasi', async () => {
    document.cookie = 'csrf_token=abc'
    const data = { slug: 'masjid-contoh', login_url: 'https://masjid-contoh.example.test/login' }
    server.use(http.post(`${BASE}/verify`, () => HttpResponse.json({ data })))
    await expect(verifySignup('tok', 'sandi-panjang-sekali')).resolves.toEqual(data)
    await expect(requests[0].json()).resolves.toEqual({ token: 'tok', password: 'sandi-panjang-sekali' })
    expectPlainRequest(requests[0])
  })
})

describe('tanpa VITE_API_BASE', () => {
  const base = config.apiBase
  beforeEach(() => {
    config.apiBase = ''
  })
  afterEach(() => {
    config.apiBase = base
  })

  it('memanggil /api/v1 di origin halaman', async () => {
    const own = `${location.origin}/api/v1/public/signup`
    server.use(
      http.get(`${own}/slug`, () => HttpResponse.json({ data: { available: true } })),
      http.post(own, () => HttpResponse.json({ data: { ok: true } })),
    )
    await expect(checkSlug('abc')).resolves.toEqual({ available: true })
    await expect(createSignup(signup)).resolves.toBeUndefined()
    expect(requests.map((r) => r.url)).toEqual([`${own}/slug?slug=abc`, own])
  })
})

describe('batas waktu', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const writes: [string, () => Promise<unknown>][] = [
    ['createSignup', () => createSignup(signup)],
    ['verifySignup', () => verifySignup('tok', 'sandi')],
  ]

  it.each<[string, (signal: AbortSignal) => Promise<unknown>]>([
    ['createSignup', (signal) => createSignup(signup, signal)],
    ['verifySignup', (signal) => verifySignup('tok', 'sandi', signal)],
  ])('%s: signal pemanggil tetap berlaku di samping batas waktu', async (_name, call) => {
    server.use(http.post(`${BASE}*`, () => new Promise<never>(() => {})))
    const controller = new AbortController()
    const result = call(controller.signal)
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  })

  it.each(writes)('%s: tanpa jawaban 30 detik menjadi ApiError status 0', async (_name, call) => {
    server.use(http.post(`${BASE}*`, () => new Promise<never>(() => {})))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let settled: unknown
    void call().catch((err: unknown) => {
      settled = err
    })
    await vi.advanceTimersByTimeAsync(29_000)
    expect(settled).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1_000)
    vi.useRealTimers()
    await vi.waitFor(() => expect(settled).toBeInstanceOf(ApiError))
    expect(settled).toMatchObject({ status: 0, code: 'NETWORK' })
  })
})

describe('galat', () => {
  const calls: [string, () => Promise<unknown>][] = [
    ['checkSlug', () => checkSlug('abc')],
    ['createSignup', () => createSignup(signup)],
    ['verifySignup', () => verifySignup('tok', 'sandi')],
  ]
  const anyRequest = (resolver: () => Response) => http.all(`${BASE}*`, resolver)

  it.each(calls)('%s: problem+json menjadi ApiError dengan detail dan errors', async (_name, call) => {
    const errors = [{ field: 'password', message: 'Kata sandi tidak cocok' }]
    server.use(anyRequest(() => problem(422, { code: 'VALIDATION_ERROR', detail: 'Validasi gagal', errors })))
    const err = await failure(call())
    expect(err).toMatchObject({ status: 422, code: 'VALIDATION_ERROR', detail: 'Validasi gagal', errors })
  })

  it.each(calls)('%s: gagal jaringan menjadi ApiError status 0', async (_name, call) => {
    // Termasuk 502 dari proxy tanpa header CORS: di browser fetch menolak dengan TypeError.
    server.use(anyRequest(() => HttpResponse.error()))
    const err = await failure(call())
    expect(err).toMatchObject({ status: 0, code: 'NETWORK', errors: [] })
  })

  it('galat tanpa body JSON tetap membawa status', async () => {
    server.use(anyRequest(() => new HttpResponse('Bad gateway', { status: 502 })))
    const err = await failure(checkSlug('abc'))
    expect(err).toMatchObject({ status: 502, code: 'INTERNAL', detail: '', errors: [] })
  })
})
