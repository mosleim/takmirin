import { Avatar } from '@/components/ui/Avatar'
import type { PublicPosition } from './types'

const byOrder = (a: PublicPosition, b: PublicPosition) => a.sort_order - b.sort_order

function Node({ p, depth }: { p: PublicPosition; depth: number }) {
  const kids = [...(p.children ?? [])].sort(byOrder)
  return (
    <li className={depth > 0 ? 'relative pt-3 pl-5' : 'relative'}>
      {depth > 0 && (
        <>
          <span aria-hidden className="absolute top-0 bottom-0 left-0 border-l border-border" />
          <span aria-hidden className="absolute top-9 left-0 w-4 border-t border-border" />
        </>
      )}
      <div className="rounded-lg border border-border bg-surface p-3 shadow-sm" data-testid="public-position">
        <h3 className="text-sm font-bold break-words text-primary">{p.title}</h3>
        {p.holders.length === 0 ? (
          <p className="mt-1 text-sm text-muted italic">Belum ada pemegang jabatan</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {p.holders.map((h) => (
              <li key={`${h.full_name}-${h.photo_url ?? ''}`} className="flex items-center gap-3">
                <Avatar name={h.full_name} src={h.photo_url} />
                <span className="min-w-0 text-base font-semibold break-words">{h.full_name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {kids.length > 0 && (
        <ul className="ml-4 mt-0 list-none">
          {kids.map((k) => (
            <Node key={k.id} p={k} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Pohon jabatan publik (presentasi saja; tanpa kontak pribadi). Satu kolom, rapi di 360 px. */
export function PublicOrgTree({ positions }: { positions: PublicPosition[] }) {
  const roots = [...positions].sort(byOrder)
  return (
    <ul className="space-y-3 list-none" aria-label="Bagan struktur organisasi">
      {roots.map((p) => (
        <Node key={p.id} p={p} depth={0} />
      ))}
    </ul>
  )
}
