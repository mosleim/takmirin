import type { BadgeTone } from '@/components/ui/Badge'
import type { KajianStatus } from './types'

export const KAJIAN_STATUS_LABEL: Record<KajianStatus, string> = {
  scheduled: 'Akan datang',
  done: 'Selesai',
  cancelled: 'Dibatalkan',
}

export const KAJIAN_STATUS_TONE: Record<KajianStatus, BadgeTone> = {
  scheduled: 'primary',
  done: 'success',
  cancelled: 'danger',
}

export const KAJIAN_STATUS_OPTIONS = (Object.keys(KAJIAN_STATUS_LABEL) as KajianStatus[]).map((value) => ({
  value,
  label: KAJIAN_STATUS_LABEL[value],
}))
