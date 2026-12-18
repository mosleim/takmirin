import { ChevronDown, ChevronRight, Ellipsis } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '@/components/ui/Avatar'
import { useIsLg } from '@/components/ui/useMediaQuery'
import { cn } from '@/lib/cn'
import type { Position } from './types'
import './OrgTree.css'

export interface OrgTreeProps {
  positions: Position[]
  /** Bila diisi, tiap kartu memiliki tombol "Kelola". */
  onManage?: (p: Position) => void
}

const byOrder = (a: Position, b: Position) => a.sort_order - b.sort_order

function PositionCard({
  p,
  onManage,
  compact,
}: {
  p: Position
  onManage?: (p: Position) => void
  compact?: boolean
}) {
  return (
    <div
      className={cn(
        'min-w-0 flex-1 rounded-lg border border-border bg-surface p-3 shadow-sm',
        compact && 'w-48 flex-none text-left',
      )}
      data-testid="position-card"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-sm font-bold break-words text-primary">{p.title}</h3>
        {onManage && (
          <button
            type="button"
            onClick={() => onManage(p)}
            aria-label={`Kelola jabatan ${p.title}`}
            className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-primary-soft"
          >
            <Ellipsis aria-hidden className="size-5" />
          </button>
        )}
      </div>
      {p.holders.length === 0 ? (
        <p className="mt-1 text-sm text-muted italic">Belum ada pemegang jabatan</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {p.holders.map((h) => (
            <li key={h.assignment_id} className="flex items-center gap-2">
              <Avatar name={h.full_name} src={h.photo_url} size="sm" />
              <span className="min-w-0 text-sm font-semibold break-words">{h.full_name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function MobileNode({ p, onManage }: { p: Position; onManage?: (p: Position) => void }) {
  const [open, setOpen] = useState(true)
  const kids = [...(p.children ?? [])].sort(byOrder)
  return (
    <li className="org-m-node">
      <div className="flex items-start gap-1">
        {kids.length > 0 ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? 'Lipat' : 'Buka'} ${p.title}`}
            onClick={() => setOpen(!open)}
            className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-primary-soft"
          >
            {open ? <ChevronDown aria-hidden className="size-5" /> : <ChevronRight aria-hidden className="size-5" />}
          </button>
        ) : null}
        <PositionCard p={p} onManage={onManage} />
      </div>
      {kids.length > 0 && open && (
        <ul className="org-m-list">
          {kids.map((c) => (
            <MobileNode key={c.id} p={c} onManage={onManage} />
          ))}
        </ul>
      )}
    </li>
  )
}

function DesktopNode({ p, onManage }: { p: Position; onManage?: (p: Position) => void }) {
  const kids = [...(p.children ?? [])].sort(byOrder)
  return (
    <li className="org-h-node">
      <PositionCard p={p} onManage={onManage} compact />
      {kids.length > 0 && (
        <ul className="org-h-list">
          {kids.map((c) => (
            <DesktopNode key={c.id} p={c} onManage={onManage} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Bagan organisasi: pohon bertingkat yang dapat dilipat di mobile, pohon horizontal di `lg`. */
export function OrgTree({ positions, onManage }: OrgTreeProps) {
  const isLg = useIsLg()
  const roots = [...positions].sort(byOrder)
  if (isLg) {
    return (
      <div className="overflow-x-auto rounded-lg border border-border bg-surface/50 p-4">
        <div className="org-h mx-auto w-max">
          <ul className="org-h-list" aria-label="Bagan organisasi">
            {roots.map((p) => (
              <DesktopNode key={p.id} p={p} onManage={onManage} />
            ))}
          </ul>
        </div>
      </div>
    )
  }
  return (
    <ul className="org-m org-m-list" aria-label="Bagan organisasi">
      {roots.map((p) => (
        <MobileNode key={p.id} p={p} onManage={onManage} />
      ))}
    </ul>
  )
}
