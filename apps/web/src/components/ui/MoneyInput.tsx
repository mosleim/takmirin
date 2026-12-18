import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'
import { fieldBase } from './fieldStyles'

const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

export interface MoneyInputProps
  extends Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'inputMode'> {
  /** Rupiah bilangan bulat; null = kosong. */
  value: number | null
  onChange: (value: number | null) => void
}

/** Input Rupiah: tampil `1.250.000`, nilai bilangan bulat (desimal ditolak), papan angka di HP. */
export function MoneyInput({ value, onChange, className, ...rest }: MoneyInputProps) {
  return (
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
        Rp
      </span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value === null ? '' : nf.format(value)}
        onChange={(e) => {
          // Rupiah bulat: koma adalah pemisah desimal (id-ID) -> bagian setelah koma dibuang, bukan digabung ke angka
          const digits = e.target.value.split(',')[0].replace(/\D/g, '')
          onChange(digits === '' ? null : Number(digits))
        }}
        className={cn(fieldBase, 'min-h-(--size-btn) pl-10 tabular', className)}
        {...rest}
      />
    </div>
  )
}
