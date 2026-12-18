import { Phone } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { rupiah } from '@/components/kas/money'
import type { DonorListItem } from './types'

/** Kartu donatur: nama, kontak, lencana "Hamba Allah" (anonim), total donasi diterima bila diketahui. */
export function DonorCard({ donor, total, count }: { donor: DonorListItem; total?: number; count?: number }) {
  return (
    <div className="flex w-full items-center gap-3 rounded-lg border border-border bg-surface p-3 text-left shadow-sm">
      <Avatar name={donor.name} size="md" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="min-w-0 text-base font-semibold break-words">{donor.name}</p>
          {donor.is_anonymous && <Badge tone="gold">Hamba Allah</Badge>}
        </div>
        {donor.phone && (
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
            <Phone aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 truncate tabular">{donor.phone}</span>
          </p>
        )}
      </div>
      {total !== undefined && (
        <div className="shrink-0 text-right">
          <p className="text-xs text-muted">Total donasi</p>
          <p className="text-base font-bold tabular">{rupiah(total)}</p>
          {count !== undefined && <p className="text-xs text-muted tabular">{count}x</p>}
        </div>
      )}
    </div>
  )
}
