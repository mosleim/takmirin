import { Download, LogOut, Share } from 'lucide-react'
import { Link } from 'react-router'
import { NavIcon } from '@/components/layout/NavIcon'
import { navConfig, visibleNav } from '@/components/layout/navConfig'
import type { NavItem } from '@/components/layout/navConfig'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { useLogout } from '@/hooks/useAuth'
import { useHealth } from '@/hooks/useHealth'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import { useMe } from '@/hooks/useMe'

const GROUPS: { key: NonNullable<NavItem['group']>; label: string }[] = [
  { key: 'organisasi', label: 'Organisasi' },
  { key: 'masjid', label: 'Masjid' },
  { key: 'sistem', label: 'Akun & sistem' },
  { key: 'pengaturan', label: 'Pengaturan' },
]

const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin',
  ketua: 'Ketua',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  anggota: 'Anggota',
}

export function Component() {
  const meQuery = useMe()
  const me = meQuery.data?.data
  const logout = useLogout()
  const install = useInstallPrompt()
  const { version } = useHealth()

  const granted = me?.permissions ?? []
  const modules = me?.enabled_modules ?? []
  const items = visibleNav(navConfig, {
    can: (p) => (Array.isArray(p) ? p : [p]).some((x) => granted.includes(x)),
    moduleEnabled: (k) => modules.includes(k),
  }).filter((i) => i.placement.includes('more'))

  return (
    <>
      <PageHeader title="Lainnya" />

      <Link to="/profil" className="block active:scale-[0.99]">
        <Card className="flex items-center gap-3">
          {me ? (
            <>
              <Avatar name={me.user.full_name} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold">{me.user.full_name}</p>
                <p className="truncate text-sm text-muted">{me.org.name}</p>
                <Badge tone="primary" className="mt-1">
                  {ROLE_LABEL[me.user.role] ?? me.user.role}
                </Badge>
              </div>
            </>
          ) : (
            <Skeleton className="h-14 w-full" />
          )}
        </Card>
      </Link>

      {GROUPS.map((g) => {
        const list = items.filter((i) => i.group === g.key)
        if (list.length === 0) return null
        return (
          <section key={g.key} className="mt-6" aria-labelledby={`grp-${g.key}`}>
            <h2 id={`grp-${g.key}`} className="mb-2 text-xs font-bold tracking-wider text-subtle uppercase">
              {g.label}
            </h2>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {list.map((item) => (
                <li key={item.key}>
                  <Link
                    to={item.path}
                    className="flex min-h-24 flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-3 shadow-sm transition-colors hover:bg-primary-soft active:scale-[0.98]"
                  >
                    <span className="grid size-10 place-items-center rounded-md bg-primary-soft text-primary">
                      <NavIcon name={item.icon} className="size-5" />
                    </span>
                    <span className="text-sm leading-tight font-semibold">{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      {(install.canInstall || install.showIosHint) && (
        <Card className="mt-6 flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-md bg-gold-soft text-gold-text">
            <Download aria-hidden className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold">Pasang aplikasi</p>
            {install.canInstall ? (
              <>
                <p className="mt-0.5 text-sm text-muted">
                  Buka Takmirin langsung dari layar utama, seperti aplikasi biasa.
                </p>
                <Button className="mt-3" onClick={() => void install.install()}>
                  Pasang sekarang
                </Button>
              </>
            ) : (
              <p className="mt-0.5 text-sm text-muted">
                Ketuk <Share aria-label="Bagikan" className="inline size-4 align-text-bottom" /> Bagikan di
                Safari, lalu pilih &quot;Tambah ke Layar Utama&quot;.
              </p>
            )}
          </div>
        </Card>
      )}

      <Button
        variant="secondary"
        block
        className="mt-6 text-danger-text"
        loading={logout.isPending}
        onClick={() => logout.mutate()}
      >
        <LogOut aria-hidden className="size-5" />
        Keluar
      </Button>

      <p className="mt-6 text-center text-xs text-subtle">
        Takmirin{version ? ` · versi ${version}` : ''}
      </p>
    </>
  )
}
