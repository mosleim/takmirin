import type { ChipOption } from '@/components/ui/FilterChips'
import type { CashCategory, CashPeriod, CashType } from './types'

export const CATEGORY_LABEL: Record<CashCategory, string> = {
  infaq_jumat: 'Infaq Jumat',
  donasi: 'Donasi',
  zakat: 'Zakat',
  wakaf: 'Wakaf',
  saldo_awal: 'Saldo awal',
  lainnya: 'Lainnya',
  operasional: 'Operasional',
  listrik_air: 'Listrik & air',
  kebersihan: 'Kebersihan',
  honor: 'Honor',
  kegiatan: 'Kegiatan',
  pembangunan: 'Pembangunan',
  sosial: 'Sosial',
}

/** Kategori yang sah per jenis (sama dengan validasi server). */
export const CATEGORIES_BY_TYPE: Record<CashType, CashCategory[]> = {
  in: ['infaq_jumat', 'donasi', 'zakat', 'wakaf', 'saldo_awal', 'lainnya'],
  out: ['operasional', 'listrik_air', 'kebersihan', 'honor', 'kegiatan', 'pembangunan', 'sosial', 'lainnya'],
}

export const TYPE_LABEL: Record<CashType, string> = { in: 'Pemasukan', out: 'Pengeluaran' }

export const TYPE_OPTIONS: ChipOption[] = [
  { value: 'in', label: 'Pemasukan' },
  { value: 'out', label: 'Pengeluaran' },
]

const ALL_CATEGORIES = [...new Set([...CATEGORIES_BY_TYPE.in, ...CATEGORIES_BY_TYPE.out])]
export const CATEGORY_OPTIONS = ALL_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))

export const PERIOD_LABEL: Record<CashPeriod, string> = { daily: 'Harian', monthly: 'Bulanan', ramadan: 'Ramadan' }
export const PERIOD_ITEMS = (['daily', 'monthly', 'ramadan'] as const).map((p) => ({ value: p, label: PERIOD_LABEL[p] }))
