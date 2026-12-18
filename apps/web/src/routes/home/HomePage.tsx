import { Link } from 'react-router'
import { NavIcon } from '@/components/layout/NavIcon'
import { navConfig, visibleNav } from '@/components/layout/navConfig'
import { Card } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/Skeleton'
import { useMe } from '@/hooks/useMe'
import { useOrganization } from '@/hooks/useOrganization'
import { formatDate } from '@/lib/format'

function greeting(hour: number): string {
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 18) return 'Selamat sore'
  return 'Selamat malam'
}

// Cangkang Beranda; ringkasan dashboard diisi tugas 13.
export function Component() {
  const me = useMe().data?.data
  const { timezone } = useOrganization()
  const now = new Date()
  const hour = Number(
    new Intl.DateTimeFormat('id-ID', { hour: 'numeric', hourCycle: 'h23', timeZone: timezone }).format(now),
  )

  const granted = me?.permissions ?? []
  const modules = me?.enabled_modules ?? []
  const shortcuts = visibleNav(navConfig, {
    can: (p) => (Array.isArray(p) ? p : [p]).some((x) => granted.includes(x)),
    moduleEnabled: (k) => modules.includes(k),
  }).filter((i) => i.placement.includes('bottom') && i.key !== 'home' && i.key !== 'lainnya')

  return (
    <>
      <section
        className="relative isolate overflow-hidden rounded-lg bg-primary-800 bg-[radial-gradient(circle_at_0%_0%,var(--color-primary-600),transparent_60%)] p-5 text-primary-100 shadow-md"
        aria-label="Sapaan"
      >
        <svg aria-hidden className="absolute -top-8 -right-8 size-44 text-primary-300 opacity-15" viewBox="0 0 48 48">
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            <rect x="10" y="10" width="28" height="28" />
            <rect x="10" y="10" width="28" height="28" transform="rotate(45 24 24)" />
            <circle cx="24" cy="24" r="6" />
          </g>
        </svg>
        {me ? (
          <div className="relative">
            <p className="text-sm font-medium">{greeting(hour)},</p>
            <p className="mt-0.5 text-2xl font-bold text-white">{me.user.full_name.split(' ')[0]}</p>
            <p className="mt-3 text-sm">
              {me.org.name} · {formatDate(now, timezone)}
            </p>
          </div>
        ) : (
          <Skeleton className="h-20 w-full bg-primary-700" />
        )}
      </section>

      {shortcuts.length > 0 && (
        <section className="mt-6" aria-labelledby="home-pintasan">
          <h2 id="home-pintasan" className="mb-2 text-xs font-bold tracking-wider text-subtle uppercase">
            Pintasan
          </h2>
          <ul className="grid grid-cols-3 gap-3">
            {shortcuts.map((s) => (
              <li key={s.key}>
                <Link to={s.path} className="block active:scale-[0.97]">
                  <Card className="flex min-h-24 flex-col items-center justify-center gap-2 p-3 text-center transition-colors hover:bg-primary-soft">
                    <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-primary">
                      <NavIcon name={s.icon} className="size-5" />
                    </span>
                    <span className="text-sm font-semibold">{s.label}</span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
