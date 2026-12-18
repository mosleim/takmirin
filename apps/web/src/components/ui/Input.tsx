import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'
import { fieldBase } from './fieldStyles'

export function Input({ className, type = 'text', ...rest }: ComponentProps<'input'>) {
  return <input type={type} className={cn(fieldBase, 'min-h-(--size-btn)', className)} {...rest} />
}
