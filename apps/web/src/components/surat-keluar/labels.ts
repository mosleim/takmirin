import type { BadgeTone } from '@/components/ui/Badge'
import type { LetterFieldType, LetterOutStatus } from './types'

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

/**
 * Nama placeholder tak dikenal pada teks/HTML (urut kemunculan, unik). `isian.*` dan `nama:*` diterima
 * di sini; kunci dan jabatannya diperiksa server.
 */
export function unknownPlaceholders(body: string): string[] {
  const seen: string[] = []
  for (const m of body.matchAll(RE)) {
    const known = KNOWN.has(m[1]) || m[1].startsWith('isian.') || m[1].startsWith('nama:')
    if (!known && !seen.includes(m[1])) seen.push(m[1])
  }
  return seen
}

/** Kunci isian yang dirujuk isi lewat `{{isian.<kunci>}}`. */
export function referencedFieldKeys(body: string): Set<string> {
  const keys = new Set<string>()
  for (const m of body.matchAll(RE)) {
    if (m[1].startsWith('isian.')) keys.add(m[1].slice('isian.'.length))
  }
  return keys
}

export const MAX_FIELDS = 20

export const FIELD_TYPE_LABEL: Record<LetterFieldType, string> = {
  text: 'Teks',
  long_text: 'Teks panjang',
  date: 'Tanggal',
  time: 'Jam',
}

// nama bawaan Object: dipakai sebagai kunci akan bertabrakan dengan properti objek nilai
const RESERVED_KEYS = ['constructor', 'prototype']

/** Kunci isian dari labelnya: `[a-z0-9_]{1,40}`, unik terhadap `taken` dengan akhiran `_2`, `_3`, dst. */
export function fieldKey(label: string, taken: string[]): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const base = slug.slice(0, 40) || 'isian'
  const used = new Set([...RESERVED_KEYS, ...taken])
  let key = base
  for (let n = 2; used.has(key); n++) key = `${base.slice(0, 40 - `_${n}`.length)}_${n}`
  return key
}

/** Isian khusus sebagai entri menu "Sisipkan". */
export const fieldPlaceholders = (fields: { key: string; label: string }[]) =>
  fields.map((f) => ({ name: `isian.${f.key}`, label: f.label, hint: 'Dari isian surat' }))

/** Teks polos dari HTML (untuk cek isi kosong). */
export function htmlToText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .trim()
}
