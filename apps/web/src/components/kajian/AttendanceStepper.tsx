import { Minus, Plus } from 'lucide-react'
import { useId } from 'react'
import { FormField } from '@/components/form'
import { Textarea } from '@/components/ui/Textarea'

export interface AttendanceStepperProps {
  count: number
  onCountChange: (n: number) => void
  notes: string
  onNotesChange: (s: string) => void
  disabled?: boolean
}

const MAX = 100000

/** Input absensi cepat: stepper angka besar (± 1, ± 10, atau ketik langsung) + catatan. */
export function AttendanceStepper({ count, onCountChange, notes, onNotesChange, disabled }: AttendanceStepperProps) {
  const id = useId()
  const set = (n: number) => onCountChange(Math.min(MAX, Math.max(0, Math.round(n) || 0)))
  const step =
    'grid size-14 shrink-0 place-items-center rounded-full border border-border bg-surface text-text hover:bg-primary-soft active:scale-95 disabled:opacity-50'
  const chip =
    'min-h-(--size-btn) min-w-14 rounded-full border border-border bg-surface px-3 text-sm font-semibold hover:bg-primary-soft disabled:opacity-50'
  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={id} className="mb-2 block text-center text-sm font-semibold">
          Jumlah jamaah hadir
        </label>
        <div className="flex items-center justify-center gap-4">
          <button type="button" aria-label="Kurangi satu" className={step} disabled={disabled || count <= 0} onClick={() => set(count - 1)}>
            <Minus aria-hidden className="size-6" />
          </button>
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX}
            value={count}
            disabled={disabled}
            onChange={(e) => set(Number(e.target.value))}
            className="h-20 w-36 rounded-lg border border-border bg-surface text-center text-4xl font-bold tabular focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
          />
          <button type="button" aria-label="Tambah satu" className={step} disabled={disabled} onClick={() => set(count + 1)}>
            <Plus aria-hidden className="size-6" />
          </button>
        </div>
        <div className="mt-3 flex justify-center gap-2">
          <button type="button" className={chip} disabled={disabled || count < 10} onClick={() => set(count - 10)}>
            -10
          </button>
          <button type="button" className={chip} disabled={disabled} onClick={() => set(count + 10)}>
            +10
          </button>
        </div>
      </div>
      <FormField label="Catatan kehadiran" hint="Contoh: jamaah memenuhi ruangan, banyak anak muda.">
        <Textarea rows={3} maxLength={1000} disabled={disabled} value={notes} onChange={(e) => onNotesChange(e.target.value)} />
      </FormField>
    </div>
  )
}
