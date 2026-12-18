// Pemformat tampilan (locale id-ID). `timeZone` = zona waktu org (useOrganization().timezone).
const LOCALE = 'id-ID'
export const DEFAULT_TIMEZONE = 'Asia/Jakarta'

type DateInput = string | number | Date | null | undefined

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null
  // tanggal murni YYYY-MM-DD ditafsirkan sebagai tanggal kalender (bukan UTC) agar tidak bergeser hari
  const d =
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T12:00:00Z`)
      : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export function formatRupiah(n: number): string {
  const body = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(Math.abs(n))
  return `${n < 0 ? '-' : ''}Rp${body}`
}

export function formatDate(value: DateInput, timeZone: string = DEFAULT_TIMEZONE): string {
  const d = toDate(value)
  if (!d) return '-'
  const tz = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? 'UTC' : timeZone
  return new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: tz,
  }).format(d)
}

export function formatDateTime(value: DateInput, timeZone: string = DEFAULT_TIMEZONE): string {
  const d = toDate(value)
  if (!d) return '-'
  const date = new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(d)
  const time = new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  })
    .format(d)
    .replace(/\./g, ':')
  return `${date} ${time}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = bytes / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 }).format(v)} ${units[i]}`
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']

/** Bulan 1..12 -> angka Romawi; di luar rentang -> string kosong. */
export function romanMonth(month: number): string {
  return ROMAN[month - 1] ?? ''
}
