import { isRouteErrorResponse, useRouteError } from 'react-router'
import { ApiError } from '@/lib/api-mutator'
import { ErrorPageShell } from './ErrorPageShell'

/** Batas galat rute: loader/lazy yang gagal (mis. /auth/me 500, jaringan putus) tampil sebagai halaman galat bermerek. */
export function RouteErrorPage() {
  const error = useRouteError()
  if (error instanceof ApiError && error.code === 'ORG_BLOCKED') {
    return (
      <ErrorPageShell code="403" title="Organisasi dinonaktifkan">
        Organisasi ini dinonaktifkan oleh pengelola layanan. Hubungi pengelola untuk mengaktifkannya kembali.
      </ErrorPageShell>
    )
  }
  const code = isRouteErrorResponse(error) ? String(error.status) : '500'
  return (
    <ErrorPageShell code={code} title="Terjadi gangguan">
      Halaman tidak dapat dimuat. Periksa sambungan Anda lalu muat ulang halaman, atau coba lagi beberapa saat lagi.
    </ErrorPageShell>
  )
}
