import { Link } from 'react-router'

// PLACEHOLDER (tugas 05-core): 05-ui mengganti tampilan.
export function Component() {
  return (
    <main className="mx-auto max-w-xl p-4">
      <h1 className="text-xl font-semibold">Akses ditolak</h1>
      <p className="text-sm text-neutral-600">
        Anda tidak memiliki izin untuk halaman ini (placeholder).
      </p>
      <Link to="/">Kembali ke Beranda</Link>
    </main>
  )
}
