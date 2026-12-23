// SATU-SATUNYA tempat `fetch` boleh dipakai di halaman depan.
// Panggilan lintas origin ke endpoint publik: tanpa cookie dan tanpa header CSRF.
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

/** Mengembalikan isi `data`. Pembatalan lewat signal tetap dilempar sebagai AbortError. */
async function request<T>(path: string, init: { body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const { body, signal } = init
  let res: Response
  try {
    res = await fetch(`${config.apiBase}${SIGNUP}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      signal,
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new ApiError({ status: 0, code: 'NETWORK' })
  }

  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null
  signal?.throwIfAborted()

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

export async function createSignup(body: SignupBody): Promise<void> {
  await request('', { body })
}

export function verifySignup(token: string, password: string): Promise<VerifiedSignup> {
  return request('/verify', { body: { token, password } })
}
