import { Link } from 'react-router'
import { CheckCheck, ChevronRight } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { FileSignature, Inbox, MailCheck, Split } from 'lucide-react'
import { useCan } from '@/hooks/useCan'
import { HomeSection } from './HomeSection'
import type { DashboardData } from './types'

interface Row {
  key: string
  label: string
  count: number
  to: string
  /** false = pengguna tidak punya izin membuka halaman tujuan; baris tampil tanpa tautan. */
  allowed: boolean
  icon: LucideIcon
}

function Line({ row }: { row: Row }) {
  const body = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-warning-soft text-warning-text">
        <row.icon aria-hidden className="size-5" />
      </span>
      <span className="min-w-0 flex-1 text-sm font-semibold">{row.label}</span>
      <span className="min-w-8 rounded-full bg-primary px-2 py-0.5 text-center text-sm font-bold text-on-primary tabular">
        {row.count}
      </span>
      {row.allowed && <ChevronRight aria-hidden className="size-4 shrink-0 text-subtle" />}
    </>
  )
  const cls = 'flex min-h-14 items-center gap-3 rounded-md px-1'
  return row.allowed ? (
    <Link to={row.to} className={`${cls} hover:bg-primary-soft`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

/** "Perlu tindakan Anda": hanya blok yang ada di respons dan bernilai > 0. */
export function ActionCard({ data }: { data: DashboardData }) {
  const canIn = useCan('letters_in:read')
  const canOut = useCan('letters_out:read')
  const canDoc = useCan('documents:read')
  const rows: Row[] = []
  if (data.my_pending_dispositions !== undefined)
    rows.push({ key: 'disposisi', label: 'Disposisi menunggu Anda', count: data.my_pending_dispositions, to: '/surat/masuk?tab=disposisi', allowed: canIn, icon: Split })
  if (data.my_pending_signatures !== undefined)
    rows.push({ key: 'ttd', label: 'Dokumen menunggu tanda tangan Anda', count: data.my_pending_signatures, to: '/dokumen?tab=perlu', allowed: canDoc, icon: FileSignature })
  if (data.letters_out_pending_review !== undefined)
    rows.push({ key: 'review', label: 'Surat keluar menunggu review', count: data.letters_out_pending_review, to: '/surat/keluar?status=review', allowed: canOut, icon: MailCheck })
  if (data.letters_in_new !== undefined)
    rows.push({ key: 'baru', label: 'Surat masuk baru', count: data.letters_in_new, to: '/surat/masuk?status=baru', allowed: canIn, icon: Inbox })
  const pending = rows.filter((r) => r.count > 0)

  return (
    <HomeSection id="home-aksi" title="Perlu tindakan Anda">
      {pending.length === 0 ? (
        <p className="flex items-center gap-2 py-2 text-sm text-muted">
          <CheckCheck aria-hidden className="size-5 text-success-text" />
          Tidak ada yang perlu ditindaklanjuti. Semua beres.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {pending.map((r) => (
            <li key={r.key}>
              <Line row={r} />
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  )
}
