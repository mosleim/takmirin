import { useEffect, useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { useSetLetterInStatus } from '@/hooks/useLettersIn'
import { cn } from '@/lib/cn'
import { STATUS_FLOW, STATUS_LABEL } from './labels'
import type { LetterInStatus } from './types'

export interface StatusSheetProps {
  open: boolean
  onClose: () => void
  letterId: string
  status: LetterInStatus
}

/** Ubah status surat. Kontrak hanya mengizinkan maju satu langkah, atau mundur satu langkah (kecuali dari arsip). */
export function StatusSheet({ open, onClose, letterId, status }: StatusSheetProps) {
  const set = useSetLetterInStatus()
  const [value, setValue] = useState<LetterInStatus>(status)
  const idx = STATUS_FLOW.indexOf(status)
  useEffect(() => {
    if (open) setValue(status)
  }, [open, status])

  const allowed = (s: LetterInStatus) => {
    const i = STATUS_FLOW.indexOf(s)
    return i === idx + 1 || (i === idx - 1 && status !== 'arsip')
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Ubah status surat"
      description="Status hanya dapat maju atau mundur satu langkah."
      footer={
        <>
          <Button
            size="lg"
            disabled={value === status}
            loading={set.isPending}
            onClick={async () => {
              try {
                await set.mutateAsync({ id: letterId, data: { status: value } })
                onClose()
              } catch {
                /* toast galat ditampilkan hook */
              }
            }}
          >
            Simpan status
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={set.isPending}>
            Batal
          </Button>
        </>
      }
    >
      <fieldset className="space-y-2 pb-2">
        <legend className="sr-only">Status surat</legend>
        {STATUS_FLOW.map((s) => {
          const isCurrent = s === status
          const ok = isCurrent || allowed(s)
          return (
            <label
              key={s}
              className={cn(
                'flex min-h-(--size-btn) items-center gap-3 rounded-md border px-3 py-2',
                value === s ? 'border-primary bg-primary-soft' : 'border-border bg-surface',
                ok ? 'cursor-pointer' : 'cursor-not-allowed opacity-50',
              )}
            >
              <input
                type="radio"
                name="status"
                value={s}
                checked={value === s}
                disabled={!ok}
                onChange={() => setValue(s)}
                className="size-5 accent-primary"
              />
              <span className="font-semibold">{STATUS_LABEL[s]}</span>
              {isCurrent && <span className="ml-auto text-xs text-muted">Saat ini</span>}
            </label>
          )
        })}
      </fieldset>
    </BottomSheet>
  )
}
