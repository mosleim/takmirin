import { Outlet, useLocation } from 'react-router'
import { useLogout } from '@/hooks/useAuth'
import { useMe } from '@/hooks/useMe'
import { AccessBanner } from './AccessBanner'
import { BottomNav } from './BottomNav'
import { OfflineBanner } from './OfflineBanner'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { UpdateToast } from './UpdateToast'
import { matchesPath } from './navActive'
import { navConfig, visibleNav } from './navConfig'

const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin',
  ketua: 'Ketua',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  anggota: 'Anggota',
}

/** Cangkang aplikasi: TopBar, BottomNav (< lg) atau Sidebar (>= lg), banner offline, toast pembaruan. */
export function AppLayout() {
  const me = useMe().data?.data
  const { pathname } = useLocation()
  const logout = useLogout()

  const granted = me?.permissions ?? []
  const modules = me?.enabled_modules ?? []
  const visible = visibleNav(navConfig, {
    can: (p) => (Array.isArray(p) ? p : [p]).some((x) => granted.includes(x)),
    moduleEnabled: (k) => modules.includes(k),
  })
  const bottom = visible.filter((i) => i.placement.includes('bottom'))
  const side = visible.filter((i) => i.placement.includes('sidebar'))

  const current = [...navConfig]
    .filter((i) => matchesPath(pathname, i.path))
    .sort((a, b) => b.path.length - a.path.length)[0]
  const title = current?.key === 'home' || !current ? (me?.org.name ?? 'Takmirin') : current.label

  return (
    <div className="min-h-dvh [--sticky-bottom:calc(var(--size-bottom-nav)+env(safe-area-inset-bottom))] [--sticky-pad:0px] lg:pl-(--size-sidebar) lg:[--sticky-bottom:0px] lg:[--sticky-pad:0px]">
      <UpdateToast />
      <Sidebar items={side} orgName={me?.org.name ?? ''} />
      <TopBar
        title={title}
        userName={me?.user.full_name ?? ''}
        roleLabel={me ? ROLE_LABEL[me.user.role] : undefined}
        onLogout={() => logout.mutate()}
      />
      <OfflineBanner />
      <AccessBanner />
      <main className="mx-auto w-full max-w-5xl min-w-0 px-4 pt-4 pb-[calc(var(--size-bottom-nav)+env(safe-area-inset-bottom)+1.5rem)] lg:pb-10">
        <div key={pathname} className="animate-rise">
          <Outlet />
        </div>
      </main>
      <BottomNav items={bottom} />
    </div>
  )
}

export const Component = AppLayout
