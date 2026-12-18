import { Link } from 'react-router'
import { BookOpenCheck, FilePlus2, MailPlus, WalletCards } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useMe } from '@/hooks/useMe'
import type { ModuleKey, Permission } from '@/lib/permissions'

interface Shortcut {
  key: string
  label: string
  to: string
  icon: LucideIcon
  /** Satu izin cukup dipenuhi (any-of); sertakan modul bila fitur bergantung pada modul. */
  any: Permission[]
  module?: ModuleKey
}

const SHORTCUTS: Shortcut[] = [
  { key: 'surat', label: 'Surat baru', to: '/surat/keluar/baru', icon: MailPlus, any: ['letters_out:write'] },
  { key: 'surat-masuk', label: 'Surat masuk baru', to: '/surat/masuk/baru', icon: MailPlus, any: ['letters_in:write'] },
  { key: 'dokumen', label: 'Unggah dokumen', to: '/dokumen/baru', icon: FilePlus2, any: ['documents:write'] },
  { key: 'kas', label: 'Catat kas', to: '/kas', icon: WalletCards, any: ['kas:write'], module: 'masjid' },
  { key: 'absensi', label: 'Absensi kajian', to: '/jadwal/kajian', icon: BookOpenCheck, any: ['kajian:write'], module: 'masjid' },
]

/** Pintasan cepat (maks. 4) sesuai izin & modul; "Surat masuk baru" hanya jadi cadangan bila tak bisa menulis surat keluar. */
export function Shortcuts() {
  const me = useMe().data?.data
  if (!me) return null
  const granted = me.permissions
  const list = SHORTCUTS.filter(
    (s) => s.any.some((p) => granted.includes(p)) && (!s.module || me.enabled_modules.includes(s.module)),
  )
    .filter((s) => s.key !== 'surat-masuk' || !granted.includes('letters_out:write'))
    .slice(0, 4)
  if (list.length === 0) return null
  return (
    <section className="my-4" aria-labelledby="home-pintasan">
      <h2 id="home-pintasan" className="mb-2 text-xs font-bold tracking-wider text-subtle uppercase">
        Pintasan
      </h2>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {list.map((s) => (
          <li key={s.key}>
            <Link
              to={s.to}
              className="flex min-h-20 items-center gap-3 rounded-lg border border-border bg-surface p-3 shadow-sm transition-colors hover:bg-primary-soft active:scale-[0.98]"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                <s.icon aria-hidden className="size-6" />
              </span>
              <span className="text-sm leading-tight font-semibold">{s.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
