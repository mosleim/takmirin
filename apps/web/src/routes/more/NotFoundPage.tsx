import { Link } from 'react-router'

// PLACEHOLDER (tugas 05-core): 05-ui mengganti tampilan.
export function Component() {
  return (
    <main className="mx-auto max-w-xl p-4">
      <h1 className="text-xl font-semibold">Halaman tidak ditemukan</h1>
      <p className="text-sm text-neutral-600">Halaman yang Anda cari tidak ada (placeholder).</p>
      <Link to="/">Kembali ke Beranda</Link>
    </main>
  )
}
