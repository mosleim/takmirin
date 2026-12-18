import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export function Card({
  padded = true,
  className,
  ...rest
}: ComponentProps<'div'> & { padded?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-lg border border-border bg-surface shadow-sm',
        padded && 'p-4',
        className,
      )}
      {...rest}
    />
  )
}
