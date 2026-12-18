import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'
import { fieldBase } from './fieldStyles'

export function Textarea({ className, rows = 4, ...rest }: ComponentProps<'textarea'>) {
  return <textarea rows={rows} className={cn(fieldBase, 'min-h-24 py-2.5', className)} {...rest} />
}
