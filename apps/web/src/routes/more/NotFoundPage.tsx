import { ErrorPageShell } from './ErrorPageShell'

export function Component() {
  return (
    <ErrorPageShell code="404" title="Halaman tidak ditemukan">
      Halaman yang Anda cari tidak ada, sudah dipindahkan, atau modulnya sedang dimatikan.
    </ErrorPageShell>
  )
}
