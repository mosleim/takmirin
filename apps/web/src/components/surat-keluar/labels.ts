import type { BadgeTone } from '@/components/ui/Badge'
import type { LetterOutStatus } from './types'

export const STATUS_LABEL: Record<LetterOutStatus, string> = {
  draft: 'Draf',
  review: 'Review',
  signing: 'Menunggu TTD',
  published: 'Terbit',
  void: 'Batal',
}
export const STATUS_TONE: Record<LetterOutStatus, BadgeTone> = {
  draft: 'neutral',
  review: 'info',
  signing: 'warning',
  published: 'success',
  void: 'danger',
}

/** Langkah alur status (stepper): Draf -> Review -> TTD -> Terbit. */
export const FLOW: { status: Exclude<LetterOutStatus, 'void'>; label: string }[] = [
  { status: 'draft', label: 'Draf' },
  { status: 'review', label: 'Review' },
  { status: 'signing', label: 'TTD' },
  { status: 'published', label: 'Terbit' },
]

/** Placeholder yang dikenal backend (render.go); disisipkan sebagai teks `{{nama}}`. */
export const PLACEHOLDERS: { name: string; label: string; hint: string }[] = [
  { name: 'nomor', label: 'Nomor surat', hint: 'Terisi saat surat disetujui' },
  { name: 'tanggal', label: 'Tanggal surat', hint: 'Mis. 18 Desember 2026' },
  { name: 'perihal', label: 'Perihal', hint: 'Dari isian perihal' },
  { name: 'penerima', label: 'Penerima', hint: 'Dari isian penerima' },
  { name: 'org', label: 'Nama organisasi', hint: 'Dari pengaturan organisasi' },
  { name: 'alamat_org', label: 'Alamat organisasi', hint: 'Dari pengaturan organisasi' },
]
const KNOWN = new Set(PLACEHOLDERS.map((p) => p.name))
const RE = /\{\{\s*([^{}]*?)\s*\}\}/g

/** Nama placeholder tak dikenal pada teks/HTML (urut kemunculan, unik); mirip validasi backend. */
export function unknownPlaceholders(body: string): string[] {
  const seen: string[] = []
  for (const m of body.matchAll(RE)) {
    if (!KNOWN.has(m[1]) && !seen.includes(m[1])) seen.push(m[1])
  }
  return seen
}

/** Teks polos dari HTML (untuk cek isi kosong). */
export function htmlToText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .trim()
}
