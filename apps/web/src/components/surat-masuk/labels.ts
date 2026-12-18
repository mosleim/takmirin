import type { BadgeTone } from '@/components/ui/Badge'
import type {
  DispositionPriority,
  DispositionStatus,
  LetterCategory,
  LetterInStatus,
} from './types'

export const STATUS_LABEL: Record<LetterInStatus, string> = {
  baru: 'Baru',
  diproses: 'Diproses',
  didisposisi: 'Didisposisi',
  selesai: 'Selesai',
  arsip: 'Arsip',
}
export const STATUS_TONE: Record<LetterInStatus, BadgeTone> = {
  baru: 'info',
  diproses: 'warning',
  didisposisi: 'primary',
  selesai: 'success',
  arsip: 'neutral',
}
/** Urutan alur status (maju/mundur satu langkah). */
export const STATUS_FLOW: LetterInStatus[] = ['baru', 'diproses', 'didisposisi', 'selesai', 'arsip']

export const CATEGORY_LABEL: Record<LetterCategory, string> = {
  undangan: 'Undangan',
  permohonan: 'Permohonan',
  pemberitahuan: 'Pemberitahuan',
  edaran: 'Edaran',
  lainnya: 'Lainnya',
}

export const PRIORITY_LABEL: Record<DispositionPriority, string> = {
  biasa: 'Biasa',
  segera: 'Segera',
  penting: 'Penting',
}
export const PRIORITY_TONE: Record<DispositionPriority, BadgeTone> = {
  biasa: 'neutral',
  segera: 'warning',
  penting: 'danger',
}

export const DISPOSITION_STATUS_LABEL: Record<DispositionStatus, string> = {
  pending: 'Menunggu',
  dibaca: 'Dibaca',
  selesai: 'Selesai',
}
export const DISPOSITION_STATUS_TONE: Record<DispositionStatus, BadgeTone> = {
  pending: 'warning',
  dibaca: 'info',
  selesai: 'success',
}

export const options = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }))
