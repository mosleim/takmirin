import { ExternalLink, Settings } from 'lucide-react'
import { Link } from 'react-router'
import { NavIcon } from '@/components/layout/NavIcon'
import { navConfig, visibleNav } from '@/components/layout/navConfig'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { useMe } from '@/hooks/useMe'

const DESCRIPTION: Record<string, string> = {
  'pengaturan-profil': 'Nama, singkatan, alamat, kontak, dan logo.',
  'pengaturan-kop': 'Baris kop surat dan pratinjaunya.',
  'pengaturan-penomoran': 'Format nomor surat, Ramadan, zona waktu.',
  'pengaturan-modul': 'Aktifkan atau nonaktifkan modul masjid.',
  'pengaturan-pengguna': 'Akun, peran, dan reset kata sandi.',
  'pengaturan-situs': 'Halaman situs publik organisasi.',
}

/** Hub `/pengaturan`: kartu ke sub-halaman sesuai izin pengguna (sumber: navConfig grup pengaturan). */
export function Component() {
  const meQuery = useMe()
  const me = meQuery.data?.data
  const granted = me?.permissions ?? []
  const modules = me?.enabled_modules ?? []
  const items = visibleNav(navConfig, {
    can: (p) => (Array.isArray(p) ? p : [p]).some((x) => granted.includes(x)),
    moduleEnabled: (k) => modules.includes(k),
  }).filter((i) => i.group === 'pengaturan')

  return (
    <>
      <PageHeader title="Pengaturan" description={me?.org.name} />
      {!me ? (
        <div aria-busy="true" aria-label="Memuat pengaturan" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Settings}
          title="Tidak ada pengaturan untuk Anda"
          description="Peran Anda belum memiliki akses ke pengaturan organisasi. Hubungi admin bila perlu."
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li key={item.key}>
              <Link
                to={item.path}
                className="flex min-h-24 items-start gap-3 rounded-lg border border-border bg-surface p-4 shadow-sm transition-colors hover:bg-primary-soft active:scale-[0.99]"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
                  <NavIcon name={item.icon} className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-base font-bold">{item.label}</span>
                  <span className="mt-0.5 block text-sm text-muted">{DESCRIPTION[item.key]}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {me && (
        <a
          href={`/p/${me.org.slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex min-h-(--size-btn) items-center gap-2 text-base font-semibold text-primary"
        >
          <ExternalLink aria-hidden className="size-5" />
          Lihat situs publik
        </a>
      )}
    </>
  )
}
