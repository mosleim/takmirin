import { CalendarDays, Download, EllipsisVertical, HandCoins, Share2 } from 'lucide-react'
import { dayLabel } from '@/components/jadwal/datetime'
import { rupiah } from '@/components/kas/money'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { METHOD_LABEL, PURPOSE_LABEL, STATUS_LABEL, STATUS_TONE } from './labels'
import type { Donation } from './types'

export interface DonationCardProps {
  donation: Donation
  canWrite: boolean
  busyId?: string | null
  onConfirm: (d: Donation) => void
  onReceipt: (d: Donation, mode: 'download' | 'share') => void
  onMore: (d: Donation) => void
}

/** Kartu donasi: donatur, jumlah, status, tujuan/metode, tanggal, nomor kwitansi + aksi (tulis hanya dengan izin). */
export function DonationCard({ donation: d, canWrite, busyId, onConfirm, onReceipt, onMore }: DonationCardProps) {
  const date = d.received_on ?? d.due_on
  return (
    <article className="rounded-lg border border-border bg-surface p-3 shadow-sm" aria-label={`Donasi ${d.donor_name}`}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-gold-soft text-gold-text">
          <HandCoins className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="min-w-0 text-base font-semibold break-words">{d.donor_name}</p>
            {d.is_anonymous && d.donor_name !== 'Hamba Allah' && <Badge tone="gold">Anonim</Badge>}
          </div>
          <p className="mt-0.5 text-sm text-muted">
            {PURPOSE_LABEL[d.purpose]} · {METHOD_LABEL[d.method]}
          </p>
        </div>
        <p className="shrink-0 text-right text-base font-bold tabular">{rupiah(d.amount)}</p>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Badge tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status]}</Badge>
        {date && (
          <span className="inline-flex items-center gap-1 text-sm text-muted">
            <CalendarDays aria-hidden className="size-4" />
            {d.status === 'pending' ? 'Jatuh tempo ' : ''}
            {dayLabel(date)}
          </span>
        )}
        {d.receipt_no && <span className="text-sm font-semibold tabular">{d.receipt_no}</span>}
        {d.plan_id && <Badge tone="info">Rutin</Badge>}
      </div>
      {d.note && <p className="mt-2 line-clamp-2 text-sm break-words text-muted">{d.note}</p>}
      {canWrite && (
        <div className="mt-3 flex flex-wrap gap-2">
          {d.status === 'pending' && (
            <Button className="flex-1" onClick={() => onConfirm(d)}>
              Konfirmasi
            </Button>
          )}
          {d.status === 'received' && (
            <>
              <Button
                variant="secondary"
                className="flex-1 px-3 text-sm whitespace-nowrap"
                loading={busyId === d.id}
                onClick={() => onReceipt(d, 'download')}
              >
                <Download aria-hidden className="size-4" />
                Unduh kwitansi
              </Button>
              <Button variant="secondary" className="px-3 text-sm" aria-label={`Bagikan kwitansi ${d.receipt_no ?? ''}`.trim()} onClick={() => onReceipt(d, 'share')}>
                <Share2 aria-hidden className="size-4" />
                Bagikan
              </Button>
            </>
          )}
          <Button variant="secondary" aria-label={`Aksi lain untuk donasi ${d.donor_name}`} className="size-11 px-0" onClick={() => onMore(d)}>
            <EllipsisVertical aria-hidden className="size-5" />
          </Button>
        </div>
      )}
    </article>
  )
}
