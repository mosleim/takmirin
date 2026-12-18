import type { ComponentProps } from 'react'
import { Input } from './Input'

/** Tanggal + jam native (`datetime-local`). */
export function DateTimeInput(props: Omit<ComponentProps<'input'>, 'type'>) {
  return <Input type="datetime-local" {...props} />
}
