import { FileText, Globe, Mail, MapPin, Network, Phone } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { BrandMark, StarPattern } from '@/components/more/BrandMark'
import { PublicHomeWidgets } from '@/components/publik/PublicHomeWidgets'
import { useOrgSlug, usePublicPath } from '@/components/publik/usePublicRoute'
import { usePageMeta } from '@/components/publik/usePageMeta'
import { Card } from '@/components/ui/Card'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { usePublicSite } from '@/hooks/usePublicSite'

function Contact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs font-bold tracking-wider text-subtle uppercase">{label}</p>
        <div className="text-base font-semibold break-words">{children}</div>
      </div>
    </li>
  )
}

/** Beranda situs publik: hero, kontak, slot widget masjid (diisi 11), dan daftar halaman. */
export function Component(props: { orgSlug?: string }) {
  const routeSlug = useOrgSlug()
  const orgSlug = props.orgSlug ?? routeSlug
  const path = usePublicPath(orgSlug)
  const query = usePublicSite(orgSlug)
  const site = query.data?.data
  usePageMeta(
    site ? site.org.name : undefined,
    site ? `Situs resmi ${site.org.name}${site.org.address ? ` — ${site.org.address}` : ''}` : undefined,
  )

  if (query.isLoading) {
    return (
      <div aria-busy="true" aria-label="Memuat beranda" className="space-y-4">
        <Skeleton className="h-64 w-full rounded-none" />
        <div className="mx-auto max-w-5xl space-y-3 px-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    )
  }
  if (query.error || !site) {
    return <ErrorState title="Beranda tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
  }
  const { org } = site
  const hasContact = !!(org.address || org.phone || org.email || org.website)

  return (
    <>
      <section className="relative isolate overflow-hidden bg-primary-900 text-white">
        <StarPattern className="text-primary-700 opacity-40" />
        <div className="relative mx-auto flex max-w-5xl flex-col items-start gap-5 px-4 py-14 md:flex-row md:items-center md:py-20">
          {org.logo_url ? (
            <img src={org.logo_url} alt="" className="size-20 shrink-0 rounded-lg bg-white object-cover shadow-md md:size-28" />
          ) : (
            <BrandMark className="size-20 shrink-0 md:size-28" />
          )}
          <div className="min-w-0 animate-rise">
            <p className="text-sm font-semibold tracking-wider text-primary-200 uppercase">
              {org.kind === 'masjid' ? 'Masjid' : 'Organisasi'} · {org.short_name}
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight break-words md:text-4xl">{org.name}</h1>
            {org.address && (
              <p className="mt-3 flex items-start gap-2 text-base text-primary-100">
                <MapPin aria-hidden className="mt-1 size-4 shrink-0" />
                <span className="min-w-0 break-words">{org.address}</span>
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-8 px-4 pt-8">
        <PublicHomeWidgets orgSlug={orgSlug} modules={site.enabled_modules} />

        <section aria-labelledby="halaman-h">
          <h2 id="halaman-h" className="mb-3 text-xl font-bold">
            Jelajahi
          </h2>
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            <li>
              <Link
                to={path('struktur')}
                className="flex min-h-16 items-center gap-3 rounded-lg border border-border bg-surface p-3 shadow-sm transition-colors hover:bg-primary-soft active:scale-[0.99]"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
                  <Network aria-hidden className="size-5" />
                </span>
                <span className="font-semibold">Struktur pengurus</span>
              </Link>
            </li>
            {site.pages.map((p) => (
              <li key={p.slug}>
                <Link
                  to={path(p.slug)}
                  className="flex min-h-16 items-center gap-3 rounded-lg border border-border bg-surface p-3 shadow-sm transition-colors hover:bg-primary-soft active:scale-[0.99]"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
                    <FileText aria-hidden className="size-5" />
                  </span>
                  <span className="min-w-0 font-semibold break-words">{p.title}</span>
                </Link>
              </li>
            ))}
          </ul>
          {site.pages.length === 0 && (
            <p className="mt-3 text-sm text-muted">Belum ada halaman yang diterbitkan.</p>
          )}
        </section>

        {hasContact && (
          <section aria-labelledby="kontak-h">
            <h2 id="kontak-h" className="mb-3 text-xl font-bold">
              Hubungi kami
            </h2>
            <Card>
              <ul className="grid gap-4 md:grid-cols-2">
                {org.address && (
                  <Contact icon={<MapPin aria-hidden className="size-5" />} label="Alamat">
                    {org.address}
                  </Contact>
                )}
                {org.phone && (
                  <Contact icon={<Phone aria-hidden className="size-5" />} label="Telepon">
                    <a href={`tel:${org.phone.replace(/[^0-9+]/g, '')}`}>{org.phone}</a>
                  </Contact>
                )}
                {org.email && (
                  <Contact icon={<Mail aria-hidden className="size-5" />} label="Email">
                    <a href={`mailto:${org.email}`}>{org.email}</a>
                  </Contact>
                )}
                {org.website && (
                  <Contact icon={<Globe aria-hidden className="size-5" />} label="Situs web">
                    <a href={org.website} target="_blank" rel="noopener noreferrer">
                      {org.website}
                    </a>
                  </Contact>
                )}
              </ul>
            </Card>
          </section>
        )}
      </div>
    </>
  )
}
