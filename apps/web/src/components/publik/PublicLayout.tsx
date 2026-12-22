import { Globe, Mail, MapPin, Menu, Phone } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { BrandMark } from '@/components/more/BrandMark'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { usePublicSite } from '@/hooks/usePublicSite'
import { ApiError } from '@/lib/api-mutator'
import { cn } from '@/lib/cn'
import { PublicNotFound } from './PublicNotFound'
import { useOrgSlug, usePublicPath } from './usePublicRoute'
import type { PublicNavItem, PublicOrg } from './types'

function Logo({ org, className }: { org: PublicOrg; className?: string }) {
  return org.logo_url ? (
    <img src={org.logo_url} alt="" className={cn('shrink-0 rounded-md object-cover', className)} />
  ) : (
    <BrandMark className={cn('shrink-0', className)} />
  )
}

function navClass({ isActive }: { isActive: boolean }) {
  return cn(
    'relative inline-flex min-h-(--size-btn) items-center px-3 text-base font-semibold whitespace-nowrap transition-colors',
    isActive
      ? 'text-primary after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary'
      : 'text-muted hover:text-text',
  )
}

function Footer({ org }: { org: PublicOrg }) {
  const row = 'flex items-start gap-3 text-sm text-muted'
  return (
    <footer className="mt-16 border-t border-border bg-surface">
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 md:grid-cols-2">
        <div>
          <p className="text-lg font-bold">{org.name}</p>
          <p className="mt-1 text-sm text-muted">
            Situs resmi {org.kind === 'masjid' ? 'masjid' : 'organisasi'} · {org.short_name}
          </p>
        </div>
        <ul className="space-y-3">
          {org.address && (
            <li className={row}>
              <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
              <span className="min-w-0 break-words">{org.address}</span>
            </li>
          )}
          {org.phone && (
            <li className={row}>
              <Phone aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
              <a href={`tel:${org.phone.replace(/[^0-9+]/g, '')}`} className="min-h-6 font-semibold text-text">
                {org.phone}
              </a>
            </li>
          )}
          {org.email && (
            <li className={row}>
              <Mail aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
              <a href={`mailto:${org.email}`} className="min-w-0 font-semibold break-all text-text">
                {org.email}
              </a>
            </li>
          )}
          {org.website && (
            <li className={row}>
              <Globe aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
              <a
                href={org.website}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 font-semibold break-all text-text"
              >
                {org.website}
              </a>
            </li>
          )}
        </ul>
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 text-sm text-subtle">
          <span>
            © {new Date().getFullYear()} {org.name}
          </span>
          <Link
            to="/login"
            className="inline-flex min-h-(--size-btn) items-center font-semibold text-primary"
          >
            Masuk pengurus
          </Link>
        </div>
      </div>
    </footer>
  )
}

interface ShellProps {
  orgSlug: string
  org: PublicOrg
  nav: PublicNavItem[]
  homeTo: string
  children: ReactNode
}

function Shell({ orgSlug, org, nav, homeTo, children }: ShellProps) {
  const [open, setOpen] = useState(false)
  const path = usePublicPath(orgSlug)
  const to = (n: PublicNavItem) => (n.slug ? path(n.slug) : homeTo)
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#isi"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-md"
      >
        Lewati ke isi halaman
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-(--size-top-bar) max-w-5xl items-center gap-3 px-4">
          <Link to={homeTo} className="flex min-w-0 flex-1 items-center gap-3">
            <Logo org={org} className="size-9" />
            <span className="truncate text-base font-bold">{org.name}</span>
          </Link>
          <Button
            variant="secondary"
            aria-label="Buka menu"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className="size-11 shrink-0 px-0 md:hidden"
          >
            <Menu aria-hidden className="size-6" />
          </Button>
        </div>
        <nav aria-label="Menu situs" className="hidden border-t border-border md:block">
          <ul className="scrollbar-none mx-auto flex max-w-5xl gap-1 overflow-x-auto px-1">
            {nav.map((n) => (
              <li key={n.slug || 'beranda'}>
                <NavLink to={to(n)} end className={navClass}>
                  {n.title}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <Dialog open={open} onClose={() => setOpen(false)} title="Menu" variant="sheet" className="md:hidden">
        <nav aria-label="Menu situs (seluler)">
          <ul className="pb-4">
            {nav.map((n) => (
              <li key={n.slug || 'beranda'}>
                <NavLink
                  to={to(n)}
                  end
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-12 items-center rounded-md px-3 text-base font-semibold',
                      isActive ? 'bg-primary-soft text-primary' : 'hover:bg-primary-soft',
                    )
                  }
                >
                  {n.title}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </Dialog>

      <main id="isi" className="min-w-0 flex-1">
        {children}
      </main>
      <Footer org={org} />
    </div>
  )
}

/**
 * Layout situs publik (`/p/:orgSlug/*` dan alamat pendek organisasi bawaan): tanpa login, tanpa AppLayout. Navigasi dari `getPublicSite.nav`.
 * Props dipakai saat beranda publik tampil di `/` (tanpa parameter rute).
 */
export function PublicLayout(props: { orgSlug?: string; homeTo?: string; children?: ReactNode }) {
  const routeSlug = useOrgSlug()
  const orgSlug = props.orgSlug ?? routeSlug
  const path = usePublicPath(orgSlug)
  const query = usePublicSite(orgSlug)
  const site = query.data?.data

  if (query.isLoading) {
    return (
      <div aria-busy="true" aria-label="Memuat situs" className="mx-auto max-w-5xl space-y-4 p-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }
  if (query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 422)) {
    return (
      <div className="min-h-dvh">
        <PublicNotFound what="Situs" />
      </div>
    )
  }
  if (query.error || !site) {
    return (
      <div className="min-h-dvh">
        <ErrorState title="Situs tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
      </div>
    )
  }
  return (
    <Shell orgSlug={orgSlug} org={site.org} nav={site.nav} homeTo={props.homeTo ?? path()}>
      {props.children ?? <Outlet />}
    </Shell>
  )
}

export const Component = PublicLayout
