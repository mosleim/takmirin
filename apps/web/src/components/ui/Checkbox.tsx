import { useId } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface CheckboxProps extends Omit<ComponentProps<'input'>, 'type'> {
  label: ReactNode
  hint?: ReactNode
}

export function Checkbox({ label, hint, className, id, ...rest }: CheckboxProps) {
  const auto = useId()
  const inputId = id ?? auto
  return (
    <div className={cn('flex min-h-(--size-btn) items-start gap-3 py-2', className)}>
      <input
        id={inputId}
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 rounded-sm accent-primary"
        {...rest}
      />
      <label htmlFor={inputId} className="text-base leading-snug">
        {label}
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </label>
    </div>
  )
}
