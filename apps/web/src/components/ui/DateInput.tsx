import type { ComponentProps } from 'react'
import { Input } from './Input'

/** Tanggal native (`YYYY-MM-DD`). */
export function DateInput(props: Omit<ComponentProps<'input'>, 'type'>) {
  return <Input type="date" {...props} />
}
