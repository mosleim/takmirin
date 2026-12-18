import { Check, Ban } from 'lucide-react'
import { cn } from '@/lib/cn'
import { FLOW } from './labels'
import type { LetterOutStatus } from './types'

/**
 * Stepper alur status surat keluar: Draf -> Review -> TTD -> Terbit.
 * Surat batal (`void`) menampilkan langkah TTD sebagai batal; langkah sesudahnya tidak tercapai.
 */
export function LetterStatusStepper({ status }: { status: LetterOutStatus }) {
  const voided = status === 'void'
  // void hanya dari signing: posisi terakhir yang dicapai = TTD
  const current = voided ? 2 : FLOW.findIndex((f) => f.status === status)
  return (
    <ol aria-label="Alur status surat" className="flex items-start">
      {FLOW.map((f, i) => {
        const done = i < current || (status === 'published' && i === current)
        const active = i === current && !done
        const broken = voided && i === current
        return (
          <li
            key={f.status}
            aria-current={active || broken ? 'step' : undefined}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center"
          >
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  'absolute top-4 right-1/2 h-0.5 w-full',
                  i <= current ? 'bg-primary' : 'bg-border',
                )}
              />
            )}
            <span
              aria-hidden
              className={cn(
                'relative z-10 grid size-8 place-items-center rounded-full text-sm font-bold',
                done && 'bg-primary text-on-primary',
                active &&
                  'border-2 border-primary bg-surface text-primary ring-4 ring-primary-soft',
                broken && 'border-2 border-danger bg-danger-soft text-danger-text ring-0',
                !done && !active && !broken && 'border-2 border-border bg-surface text-muted',
              )}
            >
              {broken ? <Ban className="size-4" /> : done ? <Check className="size-4" /> : i + 1}
            </span>
            <span
              className={cn(
                'text-xs leading-tight font-semibold',
                active
                  ? 'text-primary'
                  : broken
                    ? 'text-danger-text'
                    : done
                      ? 'text-text'
                      : 'text-muted',
              )}
            >
              {broken ? 'Batal' : f.label}
              <span className="sr-only">
                {done ? ' (selesai)' : active ? ' (tahap saat ini)' : broken ? ' (dibatalkan)' : ''}
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
