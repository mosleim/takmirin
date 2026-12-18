import type { ScheduleKind, SchedulePrayer } from './types'

export const KIND_LABEL: Record<ScheduleKind, string> = { imam: 'Imam', khatib: 'Khatib' }

export const PRAYER_LABEL: Record<SchedulePrayer, string> = {
  subuh: 'Subuh',
  dzuhur: 'Dzuhur',
  ashar: 'Ashar',
  maghrib: 'Maghrib',
  isya: 'Isya',
  jumat: 'Jumat',
  tarawih: 'Tarawih',
  idul_fitri: 'Idul Fitri',
  idul_adha: 'Idul Adha',
  lainnya: 'Lainnya',
}

export const PRAYER_OPTIONS = (Object.keys(PRAYER_LABEL) as SchedulePrayer[]).map((value) => ({
  value,
  label: PRAYER_LABEL[value],
}))

export const KIND_OPTIONS = (Object.keys(KIND_LABEL) as ScheduleKind[]).map((value) => ({
  value,
  label: KIND_LABEL[value],
}))

/** Jam mulai-selesai bawaan per waktu salat (dapat diubah pengguna). Sama dengan data contoh seed. */
export const PRAYER_DEFAULT_TIME: Record<SchedulePrayer, [string, string]> = {
  subuh: ['04:35', '05:05'],
  dzuhur: ['12:00', '12:30'],
  ashar: ['15:15', '15:45'],
  maghrib: ['18:00', '18:30'],
  isya: ['19:00', '19:30'],
  jumat: ['11:45', '13:00'],
  tarawih: ['19:30', '21:00'],
  idul_fitri: ['06:30', '08:00'],
  idul_adha: ['06:30', '08:00'],
  lainnya: ['08:00', '09:00'],
}
