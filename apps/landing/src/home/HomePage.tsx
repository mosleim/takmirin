import type { ReactNode } from 'react'
import { config } from '../config'
import { SignupForm } from '../signup/SignupForm'

const FEATURES: { title: string; text: string; icon: ReactNode }[] = [
  {
    title: 'Surat masuk dan keluar',
    text: 'Catat, disposisikan, dan terbitkan surat bernomor rapi.',
    icon: <path d="M3 6h18v12H3zM3 7l9 7 9-7" />,
  },
  {
    title: 'Dokumen dan tanda tangan',
    text: 'Tanda tangani dokumen secara daring dan periksa keasliannya lewat QR.',
    icon: <path d="M6 3h9l4 4v14H6zM15 3v4h4M9 16c2-4 3 1 6-2" />,
  },
  {
    title: 'Struktur dan anggota',
    text: 'Susunan pengurus, masa jabatan, dan data anggota di satu tempat.',
    icon: <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 2.5-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6" />,
  },
  {
    title: 'Situs publik',
    text: 'Halaman organisasi untuk profil, pengumuman, dan kegiatan.',
    icon: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />,
  },
  {
    title: 'Modul masjid',
    text: 'Jadwal imam dan khatib, kajian, kas, serta donatur.',
    icon: <path d="M4 21v-8h16v8M6 13c0-4 3-4 6-9 3 5 6 5 6 9M10 21v-3a2 2 0 0 1 4 0v3M3 21h18" />,
  },
]

/**
 * HP: perkenalan, formulir, lalu fitur, supaya tombol Daftar (bilah lengket) sudah tampak saat halaman dibuka.
 * Desktop: formulir di kolom kanan. Jangan beri `overflow` pada pembungkus formulir (bilah lengket)
 * atau bingkai berpadding (widget Turnstile butuh lebar 300px di layar 360px).
 */
export function HomePage() {
  return (
    <main className="mx-auto grid max-w-lg grid-cols-[minmax(0,1fr)] gap-8 px-4 py-6 lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:py-12">
      <header>
        <p className="text-sm font-bold text-primary">Takmirin</p>
        <h1 className="mt-1 text-2xl font-bold lg:text-3xl">Urusan organisasi dan masjid, tertata di satu tempat</h1>
        <p className="mt-2 text-muted">
          Aplikasi untuk pengurus: surat, dokumen, anggota, dan kegiatan, nyaman dipakai dari HP.
        </p>
        <p className="mt-3 text-muted">
          <span className="text-2xl font-bold text-primary">Rp30.000</span> per bulan per organisasi.
        </p>
        <p className="mt-2 text-sm text-muted">
          Bayar lewat transfer ke BCA <span className="font-bold break-all">0391593042</span> a.n. Muhammad Bukhori
          Muslim, lalu kirim bukti transfer dan alamat organisasi Anda ke{' '}
          <a href="mailto:takmirin@mosleim.com" className="font-semibold text-primary underline">
            takmirin@mosleim.com
          </a>
          .
        </p>
      </header>

      <section aria-labelledby="daftar" className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <h2 id="daftar" className="text-xl font-bold">
          Daftarkan organisasi
        </h2>
        <p className="mt-1 mb-4 text-sm text-subtle">Data pendaftaran hanya dipakai untuk membuat akun.</p>
        <SignupForm />
      </section>

      <div className="flex flex-col gap-6 lg:col-start-1">
        <ul className="flex flex-col gap-3">
          {FEATURES.map((f) => (
            <li key={f.title} className="flex gap-3 rounded-md border border-border bg-surface p-3">
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="size-6 shrink-0 fill-none stroke-primary stroke-2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {f.icon}
              </svg>
              <div className="min-w-0">
                <h2 className="text-base font-semibold">{f.title}</h2>
                <p className="text-sm text-muted">{f.text}</p>
              </div>
            </li>
          ))}
        </ul>
        {config.repoUrl && (
          <p>
            <a href={config.repoUrl} className="inline-flex min-h-11 items-center font-semibold text-primary underline">
              Pasang di server sendiri
            </a>
          </p>
        )}
      </div>
    </main>
  )
}
