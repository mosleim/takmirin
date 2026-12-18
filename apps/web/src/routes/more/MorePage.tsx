import { Link } from 'react-router'
import { navConfig, visibleNav } from '@/components/layout/navConfig'
import { useMe } from '@/hooks/useMe'

// PLACEHOLDER (tugas 05-core): 05-ui mengganti tampilan.
export function Component() {
  const me = useMe().data?.data
  const granted = me?.permissions ?? []
  const modules = me?.enabled_modules ?? []
  const items = visibleNav(navConfig, {
    can: (p) => (Array.isArray(p) ? p : [p]).some((x) => granted.includes(x)),
    moduleEnabled: (k) => modules.includes(k),
  }).filter((i) => i.placement.includes('more'))
  return (
    <main className="mx-auto max-w-xl p-4">
      <h1 className="text-xl font-semibold">Lainnya</h1>
      <p className="text-sm text-neutral-600">Halaman Lainnya belum dibuat (placeholder).</p>
      <ul className="mt-3 space-y-1">
        {items.map((i) => (
          <li key={i.key}>
            <Link to={i.path}>{i.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
