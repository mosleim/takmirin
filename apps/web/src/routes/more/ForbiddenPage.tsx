import { ErrorPageShell } from './ErrorPageShell'

export function Component() {
  return (
    <ErrorPageShell code="403" title="Akses ditolak">
      Anda tidak memiliki izin untuk membuka halaman ini. Hubungi pengurus bila Anda merasa ini keliru.
    </ErrorPageShell>
  )
}
