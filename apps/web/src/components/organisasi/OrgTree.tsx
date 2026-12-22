import { Ellipsis } from 'lucide-react'
import { useState } from 'react'
import { HolderList } from '@/components/organisasi/HolderList'
import { FilterChips } from '@/components/ui/FilterChips'
import { useIsLg } from '@/components/ui/useMediaQuery'
import { cn } from '@/lib/cn'
import { CATEGORY_LABEL, groupPositions, type PositionCategory } from '@/lib/groupPositions'
import type { Position } from './types'
import './OrgTree.css'

export interface OrgTreeProps {
  positions: Position[]
  /** Bila diisi, tiap kartu memiliki tombol "Kelola". */
  onManage?: (p: Position) => void
}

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
        <HolderList holders={p.holders} />
      )}
    </div>
  )
}

/** Anak sudah disaring dan diurutkan oleh `groupPositions`. */
function DesktopNode({ p, onManage }: { p: Position; onManage?: (p: Position) => void }) {
  const kids = p.children ?? []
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

function DesktopTree({
  roots,
  label,
  onManage,
  dashed,
}: {
  roots: Position[]
  label: string
  onManage?: (p: Position) => void
  dashed?: boolean
}) {
  return (
    <div className={cn('org-h mx-auto w-max', dashed && 'org-dashed')}>
      <ul className="org-h-list" aria-label={label}>
        {roots.map((p) => (
          <DesktopNode key={p.id} p={p} onManage={onManage} />
        ))}
      </ul>
    </div>
  )
}

const flatten = (nodes: Position[]): Position[] => nodes.flatMap((p) => [p, ...flatten(p.children ?? [])])

const CHIPS: { value: PositionCategory; label: string }[] = [
  { value: 'dewan', label: 'Dewan' },
  { value: 'harian', label: 'Harian' },
  { value: 'seksi', label: 'Seksi' },
]

function MobileList({
  groups,
  grouped,
  onManage,
}: {
  groups: Record<PositionCategory, Position[]>
  grouped: boolean
  onManage?: (p: Position) => void
}) {
  const [filter, setFilter] = useState('')
  const active = grouped ? filter : ''
  const shown = CHIPS.map((c) => c.value).filter((k) =>
    active ? k === active : groups[k].length > 0,
  )
  return (
    <div className="space-y-5">
      {grouped && (
        <FilterChips options={CHIPS} value={active} onChange={setFilter} label="Saring kelompok" />
      )}
      {shown.map((k) => (
        <section key={k}>
          {grouped && <h2 className="mb-2 text-base font-bold">{CATEGORY_LABEL[k]}</h2>}
          {groups[k].length === 0 ? (
            <p className="text-sm text-muted">Belum ada jabatan di kelompok ini.</p>
          ) : (
            <ul className="space-y-2" aria-label={CATEGORY_LABEL[k]}>
              {flatten(groups[k]).map((p) => (
                <li key={p.id} className="flex">
                  <PositionCard p={p} onManage={onManage} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}

/** Bagan organisasi: daftar berkelompok di ponsel, bagan hirarki (dewan, harian, seksi) di `lg`. */
export function OrgTree({ positions, onManage }: OrgTreeProps) {
  const isLg = useIsLg()
  const groups = groupPositions(positions)
  const { dewan, harian, seksi } = groups
  if (!isLg) {
    return (
      <MobileList groups={groups} grouped={dewan.length > 0 || seksi.length > 0} onManage={onManage} />
    )
  }
  return (
    <>
      <div
        className={cn(
          'overflow-x-auto rounded-lg border border-border bg-surface/50 p-4',
          dewan.length > 0 && 'org-legend',
        )}
      >
        {dewan.length > 0 && (
          <DesktopTree roots={dewan} label={CATEGORY_LABEL.dewan} onManage={onManage} dashed />
        )}
        {dewan.length > 0 && (harian.length > 0 || seksi.length > 0) && (
          <div aria-hidden className="org-link org-dashed" />
        )}
        {harian.length > 0 && (
          <DesktopTree roots={harian} label={CATEGORY_LABEL.harian} onManage={onManage} />
        )}
        {harian.length > 0 && seksi.length > 0 && <div aria-hidden className="org-link" />}
        {seksi.length > 0 && (
          <ul
            className={cn('org-row', harian.length > 0 && 'org-row-linked')}
            aria-label={CATEGORY_LABEL.seksi}
          >
            {seksi.map((p) => (
              <li key={p.id} className="flex">
                <PositionCard p={p} onManage={onManage} compact />
              </li>
            ))}
          </ul>
        )}
      </div>
      {dewan.length > 0 && (
        <p className="mt-2 text-sm text-muted">Garis utuh: komando. Garis putus-putus: nasihat.</p>
      )}
    </>
  )
}
