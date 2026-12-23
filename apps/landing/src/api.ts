// SATU-SATUNYA tempat `fetch` boleh dipakai di halaman depan.
// Endpoint publik: satu host dengan halaman depan (/api/*), atau VITE_API_BASE bila lain.
// Tanpa cookie dan tanpa header CSRF.
import { config } from './config'

export interface ApiFieldError {
  field: string
  message: string
}

export class ApiError extends Error {
  /** Status HTTP; 0 = server tidak terjangkau (atau jawaban diblokir CORS). */
  status: number
  code: string
  detail: string
  errors: ApiFieldError[]

  constructor(init: { status: number; code?: string; detail?: string; errors?: ApiFieldError[] }) {
    super(init.detail || `HTTP ${init.status}`)
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code ?? 'INTERNAL'
    this.detail = init.detail ?? ''
    this.errors = init.errors ?? []
  }
}

export interface SignupBody {
  org_name: string
  org_kind: 'umum' | 'masjid'
  slug: string
  full_name: string
  email: string
  password: string
  turnstile_token?: string
}

export interface SlugStatus {
  available: boolean
  reason?: string
}

export interface VerifiedSignup {
  slug: string
  login_url: string
}

const SIGNUP = '/api/v1/public/signup'

// Batas tunggu permintaan tulis, agar formulir tidak berputar selamanya.
const WRITE_TIMEOUT_MS = 30_000

/**
 * Mengembalikan isi `data`. Pembatalan lewat signal tetap dilempar sebagai AbortError;
 * lewat batas waktu dianggap gagal jaringan.
 */
async function request<T>(
  path: string,
  init: { body?: unknown; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T> {
  const { body, signal, timeoutMs } = init
  const timeout = timeoutMs === undefined ? undefined : new AbortController()
  const timer = timeout && setTimeout(() => timeout.abort(), timeoutMs)
  // Signal pemanggil tidak boleh hilang ketika ada batas waktu.
  const abort = () => timeout?.abort()
  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort)
  let res: Response
  let json: Record<string, unknown> | null
  try {
    res = await fetch(`${config.apiBase}${SIGNUP}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      signal: timeout?.signal ?? signal,
    })
    json = (await res.json().catch(() => null)) as Record<string, unknown> | null
  } catch (err) {
    if (signal?.aborted) throw err
    throw new ApiError({ status: 0, code: 'NETWORK' })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
  signal?.throwIfAborted()
  if (timeout?.signal.aborted) throw new ApiError({ status: 0, code: 'NETWORK' })

  if (!res.ok) {
    throw new ApiError({
      status: res.status,
      code: json?.code as string | undefined,
      detail: json?.detail as string | undefined,
      errors: json?.errors as ApiFieldError[] | undefined,
    })
  }
  // 200 tanpa `data` (mis. apiBase salah sehingga yang menjawab halaman HTML) bukan keberhasilan.
  if (!json?.data) throw new ApiError({ status: res.status })
  return json.data as T
}

export function checkSlug(slug: string, signal?: AbortSignal): Promise<SlugStatus> {
  return request(`/slug?${new URLSearchParams({ slug })}`, { signal })
}

export async function createSignup(body: SignupBody, signal?: AbortSignal): Promise<void> {
  await request('', { body, signal, timeoutMs: WRITE_TIMEOUT_MS })
}

export function verifySignup(token: string, password: string, signal?: AbortSignal): Promise<VerifiedSignup> {
  return request('/verify', { body: { token, password }, signal, timeoutMs: WRITE_TIMEOUT_MS })
}
