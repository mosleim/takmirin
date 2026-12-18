import { cloneElement, useId } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface ControlA11y {
  id: string
  'aria-invalid'?: true
  'aria-describedby'?: string
  'aria-required'?: true
}

export interface FormFieldProps {
  label: string
  /** Pesan error (mis. `form.formState.errors.x?.message`, termasuk dari `applyApiErrors`). */
  error?: string
  hint?: ReactNode
  required?: boolean
  /**
   * Satu kontrol (Input, Select, ...): `id`, `aria-invalid`, `aria-describedby` disuntikkan.
   * Bila kontrol dibungkus elemen lain, pakai fungsi dan teruskan propsnya sendiri.
   */
  children: ReactElement<Record<string, unknown>> | ((a11y: ControlA11y) => ReactNode)
  className?: string
}

/** Label + kontrol + pesan error + teks bantu. Kompatibel dengan RHF `register` maupun `Controller`. */
export function FormField({ label, error, hint, required, children, className }: FormFieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errId = `${id}-err`
  const describedBy = [hint && !error ? hintId : null, error ? errId : null].filter(Boolean).join(' ')
  const a11y: ControlA11y = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy || undefined,
    'aria-required': required ? true : undefined,
  }
  const control =
    typeof children === 'function'
      ? children(a11y)
      : cloneElement(children, { ...a11y, id: (children.props.id as string | undefined) ?? id })
  const controlId =
    typeof children === 'function' ? id : ((children.props.id as string | undefined) ?? id)

  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={controlId} className="block text-sm font-semibold">
        {label}
        {required && (
          <span aria-hidden className="ml-0.5 text-danger-text">
            *
          </span>
        )}
      </label>
      {control}
      {hint && !error && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="text-sm font-medium text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}
