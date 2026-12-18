import type { BadgeTone } from '@/components/ui/Badge'
import type { ChipOption } from '@/components/ui/FilterChips'
import type { DonationMethod, DonationPurpose, DonationStatus, PlanFrequency } from './types'

export const METHOD_LABEL: Record<DonationMethod, string> = { tunai: 'Tunai', transfer: 'Transfer', qris: 'QRIS' }
export const PURPOSE_LABEL: Record<DonationPurpose, string> = {
  infaq: 'Infaq',
  sedekah: 'Sedekah',
  zakat: 'Zakat',
  wakaf: 'Wakaf',
  pembangunan: 'Pembangunan',
  lainnya: 'Lainnya',
}
export const STATUS_LABEL: Record<DonationStatus, string> = {
  pending: 'Menunggu konfirmasi',
  received: 'Diterima',
  cancelled: 'Dibatalkan',
}
export const STATUS_TONE: Record<DonationStatus, BadgeTone> = { pending: 'warning', received: 'success', cancelled: 'neutral' }

export const METHOD_OPTIONS: ChipOption[] = (Object.keys(METHOD_LABEL) as DonationMethod[]).map((v) => ({ value: v, label: METHOD_LABEL[v] }))
export const PURPOSE_OPTIONS: ChipOption[] = (Object.keys(PURPOSE_LABEL) as DonationPurpose[]).map((v) => ({ value: v, label: PURPOSE_LABEL[v] }))

export const FREQUENCY_LABEL: Record<PlanFrequency, string> = { weekly: 'Mingguan', monthly: 'Bulanan' }
export const WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const
