import type { NavItem } from './navConfig'

/** Path cocok dengan item bila sama persis (Beranda) atau diawali `path/`. */
export function matchesPath(pathname: string, path: string): boolean {
  if (path === '/') return pathname === '/'
  return pathname === path || pathname.startsWith(`${path}/`)
}

/** Kunci item BottomNav yang aktif; halaman di luar 4 tab utama (organisasi, kas, profil, ...) jatuh ke "lainnya". */
export function activeBottomKey(pathname: string, items: NavItem[]): string | undefined {
  const hit = items
    .filter((i) => i.key !== 'lainnya' && matchesPath(pathname, i.path))
    .sort((a, b) => b.path.length - a.path.length)[0]
  if (hit) return hit.key
  return items.find((i) => i.key === 'lainnya')?.key
}
