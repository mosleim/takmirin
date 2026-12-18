import { Link, useLocation } from 'react-router'
import { cn } from '@/lib/cn'
import { NavIcon } from './NavIcon'
import { activeBottomKey } from './navActive'
import type { NavItem } from './navConfig'

export interface BottomNavProps {
  /** Item dengan placement `bottom` yang sudah difilter (visibleNav). */
  items: NavItem[]
  /** Badge angka per `key` item (diisi fitur lain). */
  badges?: Record<string, number>
}

/** Navigasi bawah mobile (< lg): 4-5 item, aman dari bilah gestur lewat safe-area. */
export function BottomNav({ items, badges = {} }: BottomNavProps) {
  const { pathname } = useLocation()
  const active = activeBottomKey(pathname, items)
  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto flex h-(--size-bottom-nav) max-w-xl">
        {items.map((item) => {
          const isActive = item.key === active
          const count = badges[item.key] ?? 0
          return (
            <li key={item.key} className="flex-1">
              <Link
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'relative flex h-full flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors',
                  isActive ? 'text-primary' : 'text-subtle',
                )}
              >
                <span
                  className={cn(
                    'relative grid h-8 w-14 place-items-center rounded-full transition-colors',
                    isActive && 'bg-primary-soft',
                  )}
                >
                  <NavIcon name={item.icon} className="size-6" />
                  {count > 0 && (
                    <span className="absolute -top-0.5 right-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-xs leading-5 font-bold text-white tabular">
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                </span>
                {item.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
