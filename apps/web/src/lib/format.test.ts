import { describe, expect, it } from 'vitest'
import { formatBytes, formatDate, formatDateTime, formatRupiah, romanMonth } from './format'

describe('format', () => {
  it('formatRupiah', () => {
    expect(formatRupiah(0)).toBe('Rp0')
    expect(formatRupiah(1500000)).toBe('Rp1.500.000')
    expect(formatRupiah(-25000)).toBe('-Rp25.000')
  })
  it('formatDate: tanggal kalender tidak bergeser, timestamp mengikuti zona org', () => {
    expect(formatDate('2025-03-05')).toBe('5 Maret 2025')
    expect(formatDate('2025-03-05', 'Pacific/Auckland')).toBe('5 Maret 2025')
    expect(formatDate('2025-03-05T20:00:00Z')).toBe('6 Maret 2025') // WIB +7
    expect(formatDate('2025-03-05T20:00:00Z', 'Asia/Jayapura')).toBe('6 Maret 2025')
    expect(formatDate('2025-03-05T20:00:00Z', 'UTC')).toBe('5 Maret 2025')
    expect(formatDate(null)).toBe('-')
    expect(formatDate('bukan tanggal')).toBe('-')
  })
  it('formatDateTime', () => {
    expect(formatDateTime('2025-03-05T20:30:00Z')).toBe('6 Maret 2025 03:30')
    expect(formatDateTime('2025-03-05T20:30:00Z', 'UTC')).toBe('5 Maret 2025 20:30')
  })
  it('formatBytes', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1,5 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5 MB')
  })
  it('romanMonth', () => {
    expect(romanMonth(1)).toBe('I')
    expect(romanMonth(4)).toBe('IV')
    expect(romanMonth(12)).toBe('XII')
    expect(romanMonth(13)).toBe('')
  })
})
