import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import type { FieldValues, UseFormProps } from 'react-hook-form'
import type { z } from 'zod'

/** RHF + resolver zod. Tipe form = keluaran skema. */
export function useZodForm<S extends z.ZodType<FieldValues, z.ZodTypeDef, FieldValues>>(
  schema: S,
  props?: Omit<UseFormProps<z.infer<S>>, 'resolver'>,
) {
  return useForm<z.infer<S>>({ ...props, resolver: zodResolver(schema) })
}
