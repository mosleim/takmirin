// SATU-SATUNYA tempat `fetch` boleh dipakai (ditegakkan scripts/check-rules.sh).

export interface ApiFieldError {
  field: string
  message: string
}

export class ApiError extends Error {
  status: number
  code: string
  detail: string
  errors: ApiFieldError[]
  requestId?: string

  constructor(init: {
    status: number
    code?: string
    detail?: string
    title?: string
    errors?: ApiFieldError[]
    requestId?: string
  }) {
    super(init.detail || init.title || `HTTP ${init.status}`)
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code ?? 'INTERNAL'
    this.detail = init.detail ?? ''
    this.errors = init.errors ?? []
    this.requestId = init.requestId
  }
}

export interface MutatorConfig {
  url: string
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'get' | 'post' | 'put' | 'patch' | 'delete'
  params?: Record<string, unknown>
  data?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  /** Diisi Orval untuk respons biner; mutator sudah mengembalikan Blob untuk non-JSON. */
  responseType?: 'blob' | 'json' | 'text'
}

const API_PREFIX = '/api/v1'
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function readCookie(name: string): string | undefined {
  const hit = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : undefined
}

function buildUrl(url: string, params?: Record<string, unknown>): string {
  if (!params) return url
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    if (Array.isArray(v)) v.forEach((x) => qs.append(k, String(x)))
    else qs.append(k, String(v))
  }
  const s = qs.toString()
  return s ? `${url}${url.includes('?') ? '&' : '?'}${s}` : url
}

async function toApiError(res: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {}
  try {
    body = (await res.json()) as Record<string, unknown>
  } catch {
    /* body bukan JSON */
  }
  return new ApiError({
    status: res.status,
    code: body.code as string | undefined,
    detail: body.detail as string | undefined,
    title: (body.title as string | undefined) ?? res.statusText,
    errors: body.errors as ApiFieldError[] | undefined,
    requestId: body.request_id as string | undefined,
  })
}

let csrfPromise: Promise<void> | null = null
async function ensureCsrf(): Promise<void> {
  if (readCookie('csrf_token')) return
  csrfPromise ??= fetch(`${API_PREFIX}/auth/csrf`, { credentials: 'include' })
    .then(() => undefined)
    .finally(() => {
      csrfPromise = null
    })
  await csrfPromise
}

let refreshPromise: Promise<boolean> | null = null
function refreshSession(): Promise<boolean> {
  refreshPromise ??= (async () => {
    await ensureCsrf()
    const token = readCookie('csrf_token')
    const res = await fetch(`${API_PREFIX}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: token ? { 'X-CSRF-Token': token } : {},
    })
    return res.ok
  })()
    .catch(() => false)
    .finally(() => {
      refreshPromise = null
    })
  return refreshPromise
}

async function send(config: MutatorConfig, options?: RequestInit): Promise<Response> {
  const method = config.method.toUpperCase()
  const headers = new Headers(config.headers)
  headers.set('Accept', 'application/json, application/problem+json, */*')

  if (!SAFE_METHODS.has(method)) {
    await ensureCsrf()
    const token = readCookie('csrf_token')
    if (token) headers.set('X-CSRF-Token', token)
  }

  let body: BodyInit | undefined
  if (config.data instanceof FormData || config.data instanceof Blob) {
    // Orval menyetel 'multipart/form-data' tanpa boundary; hapus agar browser mengisi Content-Type + boundary sendiri
    if (config.data instanceof FormData) headers.delete('Content-Type')
    body = config.data
  } else if (config.data !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(config.data)
  }

  return fetch(buildUrl(config.url, config.params), {
    ...options,
    method,
    headers,
    body,
    credentials: 'include',
    signal: config.signal,
  })
}

/** Mutator Orval. Mengembalikan body JSON, `Blob` untuk non-JSON, atau undefined untuk 204. */
export async function apiMutator<T>(config: MutatorConfig, options?: RequestInit): Promise<T> {
  let res = await send(config, options)

  // /auth/me ikut disegarkan: access token kedaluwarsa tidak boleh terbaca sebagai "belum login".
  const isAuthPath =
    config.url.startsWith(`${API_PREFIX}/auth/`) && config.url !== `${API_PREFIX}/auth/me`
  if (res.status === 401 && !isAuthPath) {
    if (await refreshSession()) {
      res = await send(config, options)
    }
    if (res.status === 401) throw await toApiError(res)
  }

  if (!res.ok) throw await toApiError(res)
  if (res.status === 204) return undefined as T

  const type = res.headers.get('Content-Type') ?? ''
  if (!type.includes('json')) return (await res.blob()) as T
  return (await res.json()) as T
}

export default apiMutator
