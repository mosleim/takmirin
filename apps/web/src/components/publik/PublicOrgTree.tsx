import { HolderList } from '@/components/organisasi/HolderList'
import { OrgChart } from '@/components/organisasi/OrgChart'
import { cn } from '@/lib/cn'
import type { PublicPosition } from './types'

function PublicPositionCard({ p, compact }: { p: PublicPosition; compact: boolean }) {
  return (
    <div
      className={cn(
        'min-w-0 flex-1 rounded-lg border border-border bg-surface p-3 shadow-sm',
        compact && 'w-48 flex-none text-left',
      )}
      data-testid="public-position"
    >
      <h3 className="text-sm font-bold break-words text-primary">{p.title}</h3>
      {p.holders.length === 0 ? (
        <p className="mt-1 text-sm text-muted italic">Belum ada pemegang jabatan</p>
      ) : (
        <HolderList holders={p.holders} large={!compact} />
      )}
    </div>
  )
}

/** Bagan pengurus publik (presentasi saja; tanpa kontak pribadi), susunan sama dengan layar kelola. */
export function PublicOrgTree({ positions }: { positions: PublicPosition[] }) {
  return (
    <OrgChart
      positions={positions}
      renderCard={(p, compact) => <PublicPositionCard p={p} compact={compact} />}
    />
  )
}
