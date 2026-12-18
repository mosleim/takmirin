import { cn } from '@/lib/cn'

export interface ChipOption {
  value: string
  label: string
}

export interface FilterChipsProps {
  options: ChipOption[]
  /** Nilai terpilih; string kosong = "Semua". */
  value: string
  onChange: (value: string) => void
  allLabel?: string
  label?: string
  className?: string
}

export function FilterChips({
  options,
  value,
  onChange,
  allLabel = 'Semua',
  label = 'Filter',
  className,
}: FilterChipsProps) {
  const all: ChipOption[] = [{ value: '', label: allLabel }, ...options]
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-1', className)}
    >
      {all.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'min-h-(--size-btn) shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors',
              active
                ? 'border-primary bg-primary text-on-primary'
                : 'border-border bg-surface text-muted hover:bg-primary-soft',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
