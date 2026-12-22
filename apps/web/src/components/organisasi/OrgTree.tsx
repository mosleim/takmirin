import { Ellipsis } from 'lucide-react'
import { HolderList } from '@/components/organisasi/HolderList'
import { OrgChart } from '@/components/organisasi/OrgChart'
import { cn } from '@/lib/cn'
import type { Position } from './types'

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

/** Bagan organisasi layar kelola: susunan `OrgChart` dengan chip saring dan tombol "Kelola". */
export function OrgTree({ positions, onManage }: OrgTreeProps) {
  return (
    <OrgChart
      positions={positions}
      filterable
      renderCard={(p, compact) => <PositionCard p={p} onManage={onManage} compact={compact} />}
    />
  )
}
