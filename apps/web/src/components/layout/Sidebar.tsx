import { NavLink } from 'react-router'
import { cn } from '@/lib/cn'
import { NavIcon } from './NavIcon'
import type { NavItem } from './navConfig'

const GROUP_LABEL: Record<string, string> = {
  organisasi: 'Organisasi',
  masjid: 'Masjid',
  sistem: 'Sistem',
  pengaturan: 'Pengaturan',
}

export interface SidebarProps {
  /** Item dengan placement `sidebar` yang sudah difilter (visibleNav). */
  items: NavItem[]
  orgName: string
  badges?: Record<string, number>
}

/** Menu lengkap desktop (>= lg). */
export function Sidebar({ items, orgName, badges = {} }: SidebarProps) {
  const main = items.filter((i) => !i.group)
  const groups = Object.keys(GROUP_LABEL)
    .map((g) => ({ key: g, items: items.filter((i) => i.group === g) }))
    .filter((g) => g.items.length > 0)

  const link = (item: NavItem) => (
    <li key={item.key}>
      <NavLink
        to={item.path}
        end={item.path === '/'}
        className={({ isActive }) =>
          cn(
            'flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors',
            isActive
              ? 'bg-primary-soft text-primary'
              : 'text-muted hover:bg-primary-soft/60 hover:text-text',
          )
        }
      >
        <NavIcon name={item.icon} className="size-5 shrink-0" />
        <span className="flex-1">{item.label}</span>
        {(badges[item.key] ?? 0) > 0 && (
          <span className="rounded-full bg-danger px-1.5 text-xs leading-5 font-bold text-white tabular">
            {badges[item.key]}
          </span>
        )}
      </NavLink>
    </li>
  )

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-(--size-sidebar) flex-col border-r border-border bg-surface lg:flex">
      <div className="flex h-(--size-top-bar) shrink-0 items-center gap-3 px-5">
        <span className="grid size-9 place-items-center rounded-md bg-primary text-lg font-bold text-on-primary">T</span>
        <div className="min-w-0 leading-tight">
          <p className="text-base font-bold">Takmirin</p>
          <p className="truncate text-xs text-muted">{orgName}</p>
        </div>
      </div>
      <nav aria-label="Menu samping" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">{main.map(link)}</ul>
        {groups.map((g) => (
          <div key={g.key}>
            <p className="mb-1 px-3 text-xs font-bold tracking-wider text-subtle uppercase">{GROUP_LABEL[g.key]}</p>
            <ul className="space-y-1">{g.items.map(link)}</ul>
          </div>
        ))}
      </nav>
    </aside>
  )
}
