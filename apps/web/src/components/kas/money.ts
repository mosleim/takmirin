import { formatRupiah } from '@/lib/format'
import type { CashType } from './types'

/** "Rp 1.250.000" (bilangan bulat; spasi tak-terputus agar "Rp" tidak terpisah dari angka). */
export const rupiah = (n: number): string => formatRupiah(n).replace('Rp', 'Rp ')

/** Nominal bertanda: "+Rp 1.250.000" untuk masuk, "−Rp 85.000" untuk keluar (tanda, bukan hanya warna). */
export const signedRupiah = (type: CashType, n: number): string =>
  `${type === 'in' ? '+' : '−'}${rupiah(Math.abs(n))}`
