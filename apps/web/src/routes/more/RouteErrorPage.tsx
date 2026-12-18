import { isRouteErrorResponse, useRouteError } from 'react-router'
import { ErrorPageShell } from './ErrorPageShell'

/** Batas galat rute: loader/lazy yang gagal (mis. /auth/me 500, jaringan putus) tampil sebagai halaman galat bermerek. */
export function RouteErrorPage() {
  const error = useRouteError()
  const code = isRouteErrorResponse(error) ? String(error.status) : '500'
  return (
    <ErrorPageShell code={code} title="Terjadi gangguan">
      Halaman tidak dapat dimuat. Periksa sambungan Anda lalu muat ulang halaman, atau coba lagi beberapa saat lagi.
    </ErrorPageShell>
  )
}
