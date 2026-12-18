import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'
import { Spinner } from './Spinner'

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover shadow-sm',
  secondary: 'border border-border bg-surface text-text hover:bg-primary-soft',
  danger: 'bg-danger text-white hover:brightness-95 shadow-sm',
  ghost: 'text-primary hover:bg-primary-soft',
}

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant
  loading?: boolean
  /** Penuh lebar (default untuk aksi utama di mobile). */
  block?: boolean
  size?: 'md' | 'lg'
}

export function Button({
  variant = 'primary',
  loading = false,
  block = false,
  size = 'md',
  className,
  disabled,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md px-4 text-base font-semibold transition-colors select-none',
        'active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
        size === 'lg' ? 'min-h-(--size-btn-lg)' : 'min-h-(--size-btn)',
        variants[variant],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading && <Spinner className="size-4" label="Memproses" />}
      {children}
    </button>
  )
}
