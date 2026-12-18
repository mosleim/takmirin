import { useId } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  hint?: ReactNode
  disabled?: boolean
  className?: string
}

export function Switch({ checked, onChange, label, hint, disabled, className }: SwitchProps) {
  const labelId = useId()
  return (
    <div className={cn('flex min-h-(--size-btn) items-center justify-between gap-4 py-2', className)}>
      <span id={labelId} className="text-base leading-snug">
        {label}
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        // area ketuk 56x44 (>= 44 px); lintasan visual tetap 48x28
        className="inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-full disabled:opacity-50"
      >
        <span
          className={cn(
            'relative inline-flex h-7 w-12 items-center rounded-full border border-transparent transition-colors',
            checked ? 'bg-primary' : 'bg-border',
          )}
        >
          <span
            className={cn(
              'size-5 rounded-full bg-white shadow-sm transition-transform',
              checked ? 'translate-x-6' : 'translate-x-1',
            )}
          />
        </span>
      </button>
    </div>
  )
}
