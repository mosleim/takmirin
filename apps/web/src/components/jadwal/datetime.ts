// Pembantu tanggal/jam jadwal. Semua perhitungan hari memakai zona waktu organisasi (default Asia/Jakarta, WIB).
import { DEFAULT_TIMEZONE } from '@/lib/format'

export const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const
export const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const
export const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const

const pad = (n: number) => String(n).padStart(2, '0')

function partsOf(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const o: Record<string, string> = {}
  for (const p of f.formatToParts(date)) o[p.type] = p.value
  return { y: o.year, m: o.month, d: o.day, h: o.hour, min: o.minute }
}

/** Tanggal `YYYY-MM-DD` dan jam `HH:mm` dari instan ISO pada zona waktu `tz`. */
export function splitInstant(iso: string, tz: string = DEFAULT_TIMEZONE): { date: string; time: string } {
  const p = partsOf(new Date(iso), tz)
  return { date: `${p.y}-${p.m}-${p.d}`, time: `${p.h}:${p.min}` }
}

export const dateOf = (iso: string, tz?: string) => splitInstant(iso, tz).date
export const timeOf = (iso: string, tz?: string) => splitInstant(iso, tz).time

/** Hari ini (`YYYY-MM-DD`) di zona waktu `tz`. */
export function todayIn(tz: string = DEFAULT_TIMEZONE, now: Date = new Date()): string {
  const p = partsOf(now, tz)
  return `${p.y}-${p.m}-${p.d}`
}

/** `YYYY-MM-DD` + `HH:mm` pada zona waktu `tz` -> RFC 3339 dengan offset (mis. `2026-12-18T11:45:00+07:00`). */
export function toZonedIso(date: string, time: string, tz: string = DEFAULT_TIMEZONE): string {
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  const wall = Date.UTC(y, m - 1, d, h, min)
  // offset zona = (waktu dinding zona pada instan tebakan) - instan tebakan; dua iterasi menangani batas DST
  let utc = wall
  for (let i = 0; i < 2; i++) {
    const p = partsOf(new Date(utc), tz)
    const shown = Date.UTC(Number(p.y), Number(p.m) - 1, Number(p.d), Number(p.h), Number(p.min))
    utc = wall - (shown - utc)
  }
  const p = partsOf(new Date(utc), tz)
  const offMin = Math.round((Date.UTC(Number(p.y), Number(p.m) - 1, Number(p.d), Number(p.h), Number(p.min)) - utc) / 60000)
  const sign = offMin < 0 ? '-' : '+'
  const abs = Math.abs(offMin)
  return `${date}T${pad(h)}:${pad(min)}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

/** Bulan `YYYY-MM` dari tanggal. */
export const monthOf = (date: string) => date.slice(0, 7)

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** Geser bulan `YYYY-MM` sebanyak `n` (boleh negatif). */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

export const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)

/** Daftar tanggal `YYYY-MM-DD` dalam bulan. */
export function monthDays(month: string): string[] {
  return Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${pad(i + 1)}`)
}

/** Hari dalam pekan (0 = Minggu) dari tanggal kalender. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export const monthLabel = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return `${MONTH_NAMES[m - 1]} ${y}`
}

/** "Jumat, 18 Desember 2026". */
export function dayLabel(date: string, withYear = true): string {
  const [y, m, d] = date.split('-').map(Number)
  return `${DAY_NAMES[weekdayOf(date)]}, ${d} ${MONTH_NAMES[m - 1]}${withYear ? ` ${y}` : ''}`
}

/** Kelompokkan item per tanggal (zona waktu org), urut menaik. */
export function groupByDay<T>(items: T[], startsAt: (t: T) => string, tz?: string): [string, T[]][] {
  const map = new Map<string, T[]>()
  for (const it of items) {
    const k = dateOf(startsAt(it), tz)
    const arr = map.get(k)
    if (arr) arr.push(it)
    else map.set(k, [it])
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
}

/** Nilai `datetime-local` (`YYYY-MM-DDTHH:mm`) dari instan, pada zona waktu `tz`. */
export function toLocalInput(iso: string, tz?: string): string {
  const { date, time } = splitInstant(iso, tz)
  return `${date}T${time}`
}
