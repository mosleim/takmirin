import { Check, Hourglass, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatDateTime } from '@/lib/format'
import { SignatureStatusBadge } from './DocumentBadges'
import { currentSigner } from './labels'
import type { DocSignature, DocStatus } from './types'

const dot = {
  signed: 'bg-success text-white',
  declined: 'bg-danger text-white',
  pending: 'bg-surface text-muted border-2 border-border',
} as const

/** Garis waktu penandatangan berjenjang. Langkah yang sedang giliran diberi tanda; "Anda" untuk pengguna sendiri. */
export function SignerTimeline({
  signers,
  status,
  meId,
}: {
  signers: DocSignature[]
  status: DocStatus
  meId?: string
}) {
  const ordered = [...signers].sort((a, b) => a.step_order - b.step_order)
  const turn = currentSigner(ordered, status)
  return (
    <ol aria-label="Urutan penandatangan" className="space-y-3">
      {ordered.map((s, i) => {
        const active = turn?.id === s.id
        const Icon = s.status === 'signed' ? Check : s.status === 'declined' ? X : Hourglass
        return (
          <li key={s.id} className="relative flex gap-3">
            {i < ordered.length - 1 && (
              <span aria-hidden className="absolute top-9 bottom-[-0.75rem] left-[1.05rem] w-0.5 bg-border" />
            )}
            <span
              aria-hidden
              className={cn(
                'relative z-10 grid size-9 shrink-0 place-items-center rounded-full',
                dot[s.status],
                active && 'border-primary text-primary ring-4 ring-primary-soft',
              )}
            >
              <Icon className="size-5" />
            </span>
            <div
              className={cn(
                'min-w-0 flex-1 rounded-lg border bg-surface p-3 shadow-sm',
                active ? 'border-primary' : 'border-border',
              )}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-xs font-semibold text-muted tabular">Langkah {s.step_order}</span>
                <SignatureStatusBadge status={s.status} />
                {active && (
                  <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                    Giliran sekarang
                  </span>
                )}
              </div>
              <p className="mt-1 font-semibold break-words">
                {s.signer_name}
                {meId && s.signer_user_id === meId && (
                  <span className="ml-2 text-sm font-normal text-muted">(Anda)</span>
                )}
              </p>
              {s.signed_at && (
                <p className="text-xs text-muted">Ditandatangani {formatDateTime(s.signed_at)}</p>
              )}
              {s.decline_reason && (
                <p className="mt-2 rounded-md bg-danger-soft p-2 text-sm break-words text-danger-text">
                  Alasan penolakan: {s.decline_reason}
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
