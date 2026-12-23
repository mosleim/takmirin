// Loader route: requireAuth / requirePermission / requireModule (dipakai routes.tsx tiap fitur).
// `queryClient` adalah satu-satunya instans aplikasi; main.tsx memasangnya ke QueryClientProvider.
import { QueryClient } from '@tanstack/react-query'
import { redirect } from 'react-router'
import type { LoaderFunctionArgs } from 'react-router'
import { getGetMeQueryOptions } from '@/lib/api-generated/auth/auth'
import { getGetPublicDefaultSiteQueryOptions } from '@/lib/api-generated/site/site'
import type { ModuleKey } from '@/lib/api-generated/model/moduleKey'
import type { Permission } from '@/lib/api-generated/model/permission'
import { ApiError } from '@/lib/api-mutator'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
})

export const ME_STALE_TIME = 5 * 60 * 1000

export const meQueryOptions = () =>
  getGetMeQueryOptions({ query: { retry: false, staleTime: ME_STALE_TIME } })

/** Hanya path internal yang boleh jadi tujuan `next` (cegah open redirect). */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
}

async function ensureMe(request: Request) {
  try {
    return (await queryClient.ensureQueryData(meQueryOptions())).data
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      const url = new URL(request.url)
      throw redirect(`/login?next=${encodeURIComponent(url.pathname + url.search)}`)
    }
    throw err
  }
}

/** Loader: wajib sesi. 401 -> /login?next=<path asal>. Mengembalikan data `me`. */
export async function requireAuth({ request }: LoaderFunctionArgs) {
  return ensureMe(request)
}

const isOrgNotFound = (err: unknown) => err instanceof ApiError && err.code === 'ORG_NOT_FOUND'

async function fetchDefaultSlug(networkMode?: 'always'): Promise<string> {
  const options = getGetPublicDefaultSiteQueryOptions({ query: { retry: false, staleTime: 60 * 1000, networkMode } })
  return (await queryClient.fetchQuery(options)).data.org_slug
}

const defaultPublicSlug = () => fetchDefaultSlug().catch(() => null)

const ORG_CHECK_TIMEOUT = 3000

/**
 * Loader rute akar: hanya menolak host tanpa organisasi (ORG_NOT_FOUND). Situs publik mati, jaringan putus,
 * atau jawaban yang terlalu lama diteruskan, supaya halaman (mis. /login) tetap tampil.
 */
export async function requireKnownOrg() {
  // networkMode 'always': saat offline permintaan harus gagal, bukan dijeda TanStack tanpa batas
  const check = fetchDefaultSlug('always').then(
    () => null,
    (err: unknown) => {
      if (isOrgNotFound(err)) throw err
      return null
    },
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  const giveUp = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, ORG_CHECK_TIMEOUT, null)
  })
  // race memasang penangan pada keduanya: `check` yang kalah lalu gagal tidak jadi unhandled rejection
  try {
    return await Promise.race([check, giveUp])
  } finally {
    clearTimeout(timer)
  }
}

/** Loader alamat pendek situs publik; organisasi bawaan tanpa situs publik -> /404. */
export async function requireDefaultSite() {
  try {
    return { orgSlug: await fetchDefaultSlug() }
  } catch (err) {
    // redirect mengalahkan galat rute akar: ORG_NOT_FOUND harus diteruskan, bukan dibelokkan ke /404
    if (err instanceof ApiError && err.status === 404 && !isOrgNotFound(err)) throw redirect('/404')
    throw err
  }
}

/** Alamat pengurus yang, tanpa sesi, menampilkan halaman publik organisasi bawaan. */
const PUBLIC_TWINS = new Set(['/', '/jadwal'])

export const publicTwinPath = (pathname: string) => {
  const path = pathname.replace(/\/+$/, '') || '/'
  return PUBLIC_TWINS.has(path) ? path : null
}

/** Slug organisasi bawaan bila `err` adalah redirect login (401) di alamat kembar; selain itu `err` diteruskan. */
async function anonymousTwinSlug(err: unknown, request: Request): Promise<string> {
  if (!(err instanceof Response) || !publicTwinPath(new URL(request.url).pathname)) throw err
  if (!err.headers.get('Location')?.startsWith('/login')) throw err
  const slug = await defaultPublicSlug()
  if (!slug) throw err
  return slug
}

/**
 * Loader cangkang privat. Seperti `requireAuth`, kecuali di alamat kembar tanpa sesi: bila situs publik bawaan
 * tersedia, mengembalikan slug-nya (halaman publik tampil di alamat itu); bila tidak, tetap ke /login.
 */
export async function requireAuthOrPublicHome(args: LoaderFunctionArgs) {
  try {
    await requireAuth(args)
    return { publicSlug: null }
  } catch (err) {
    return { publicSlug: await anonymousTwinSlug(err, args.request) }
  }
}

/** Membungkus guard rute kembar: tanpa sesi tidak redirect, cangkang privat yang menampilkan halaman publiknya. */
export function allowPublicTwin(guard: (args: LoaderFunctionArgs) => Promise<unknown>) {
  return async (args: LoaderFunctionArgs) => {
    try {
      return await guard(args)
    } catch (err) {
      await anonymousTwinSlug(err, args.request)
      return null
    }
  }
}

/** Loader: wajib sesi + punya SEMUA permission yang diberikan; kalau tidak -> /403. */
export function requirePermission(...permissions: Permission[]) {
  return async ({ request }: LoaderFunctionArgs) => {
    const me = await ensureMe(request)
    if (!permissions.every((p) => me.permissions.includes(p))) throw redirect('/403')
    return me
  }
}

/** Loader: wajib sesi + modul aktif; kalau tidak -> /404 (modul OFF = rute tak ada). */
export function requireModule(key: ModuleKey) {
  return async ({ request }: LoaderFunctionArgs) => {
    const me = await ensureMe(request)
    if (!me.enabled_modules.includes(key)) throw redirect('/404')
    return me
  }
}
