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

async function defaultPublicSlug(): Promise<string | null> {
  try {
    const options = getGetPublicDefaultSiteQueryOptions({ query: { retry: false, staleTime: 60 * 1000 } })
    return (await queryClient.fetchQuery(options)).data.org_slug
  } catch {
    return null
  }
}

/**
 * Loader cangkang privat. Seperti `requireAuth`, kecuali di `/` tanpa sesi: bila situs publik bawaan tersedia,
 * mengembalikan slug-nya (beranda publik tampil di `/`); bila tidak, tetap ke /login.
 */
export async function requireAuthOrPublicHome(args: LoaderFunctionArgs) {
  try {
    await requireAuth(args)
    return { publicSlug: null }
  } catch (err) {
    // hanya redirect login (401); galat lain diteruskan ke batas galat
    if (!(err instanceof Response) || new URL(args.request.url).pathname !== '/') throw err
    const publicSlug = await defaultPublicSlug()
    if (!publicSlug) throw err
    return { publicSlug }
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
