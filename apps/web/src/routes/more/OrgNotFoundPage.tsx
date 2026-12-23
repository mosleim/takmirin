import { ErrorPageShell } from './ErrorPageShell'

/** Host tanpa organisasi. Tanpa tombol Beranda: alamat itu ada di host yang sama. */
export function OrgNotFoundPage() {
  return (
    <ErrorPageShell code="404" title="Organisasi tidak ditemukan" homeLink={false}>
      Periksa kembali alamat yang Anda buka.
    </ErrorPageShell>
  )
}
