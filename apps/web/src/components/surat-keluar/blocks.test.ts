import { Editor } from '@tiptap/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  barisBlock,
  extensions,
  insertBlock,
  kepalaBlock,
  polosBlock,
  titleProblem,
  ttdBlock,
} from './blocks'

// Editor menyimpan timer DOM; tanpa destroy, timer itu bisa jalan setelah jsdom dibongkar dan menggagalkan seluruh run.
const editors: Editor[] = []
afterEach(() => editors.splice(0).forEach((e) => e.destroy()))
const load = (content: string) => {
  const editor = new Editor({ extensions, content })
  editors.push(editor)
  return editor
}
const dom = (html: string) => new DOMParser().parseFromString(html, 'text/html')
/** Bentuk yang dikembalikan sanitizer server: tanpa colgroup/style, `<br/>`. */
const asSaved = (html: string) =>
  html
    .replace(/<colgroup>.*?<\/colgroup>/g, '')
    .replace(/ style="min-width[^"]*"/g, '')
    .replace(/<br>/g, '<br/>')
const inserted = (block: string) => {
  const editor = load('')
  insertBlock(editor, block)
  return editor.getHTML()
}
/** Sisipkan, simpan, muat ulang dua kali. */
const roundTrip = (block: string) => {
  const first = inserted(block)
  const second = load(asSaved(first)).getHTML()
  expect(load(asSaved(second)).getHTML()).toBe(second)
  expect(second).toBe(first)
  return dom(second)
}
const texts = (el: Element) => [...el.querySelectorAll(':scope > p')].map((p) => p.textContent)
const cells = (table: Element) => [...table.querySelectorAll(':scope > tbody > tr > td')]

describe('blok tata letak', () => {
  it('kepala surat: kiri Nomor/Lampiran/Perihal, kanan tanggal dan penerima', () => {
    const d = roundTrip(kepalaBlock())
    const outer = d.querySelector('table[data-layout="kepala"]')!
    const [left, right] = cells(outer)
    const inner = left.querySelector(':scope > table[data-layout="baris"]')!
    expect(cells(inner).map((c) => c.textContent)).toEqual([
      'Nomor',
      ':',
      '{{nomor}}',
      'Lampiran',
      ':',
      '-',
      'Perihal',
      ':',
      '{{perihal}}',
    ])
    expect(texts(right)).toEqual(['{{tanggal}}', 'Kepada Yth.', '{{penerima}}', 'di Tempat'])
  })

  it('baris label: tiga kolom dengan ":" di tengah', () => {
    const t = roundTrip(barisBlock()).querySelector('table[data-layout="baris"]')!
    for (const tr of t.querySelectorAll('tr')) {
      expect(tr.children).toHaveLength(3)
      expect(tr.children[1].textContent).toBe(':')
    }
  })

  it('tabel tanpa garis: dua kolom', () => {
    const t = roundTrip(polosBlock()).querySelector('table[data-layout="polos"]')!
    expect(t.querySelector('tr')!.children).toHaveLength(2)
  })

  it.each([1, 2, 3])('tanda tangan %i kolom: jabatan, tiga baris kosong, nama', (n) => {
    const titles = ['Ketua', 'Sekretaris', 'Bendahara'].slice(0, n)
    const t = roundTrip(ttdBlock(titles)).querySelector('table[data-layout="ttd"]')!
    expect(cells(t)).toHaveLength(n)
    cells(t).forEach((c, i) => {
      expect(texts(c)).toEqual([titles[i], '', '', '', `{{nama:${titles[i]}}}`])
      expect(c.innerHTML.match(/<p><br><\/p>/g)).toHaveLength(3)
    })
  })

  it('jabatan berisi & dan tanda petik bertahan setelah muat-simpan', () => {
    const title = `Ketua Dakwah & "Pendidikan" Qari' <TPA>`
    const [cell] = cells(roundTrip(ttdBlock([title])).querySelector('table')!)
    expect(texts(cell)[0]).toBe(title)
    expect(texts(cell)[4]).toBe(`{{nama:${title}}}`)
  })

  it('sesudah blok ada paragraf untuk melanjutkan mengetik', () => {
    expect(inserted(polosBlock())).toMatch(/<\/table><p><\/p>$/)
  })

  it('atribut di luar empat jenis dan tabel biasa tidak diberi data-layout', () => {
    const table = (attr: string) =>
      `<table ${attr}><tbody><tr><td><p>x</p></td></tr></tbody></table>`
    expect(load(table('data-layout="lain"')).getHTML()).not.toContain('data-layout')
    expect(load(table('')).getHTML()).not.toContain('data-layout')
  })

  it('jabatan kosong, berkurung kurawal, atau lebih dari 200 huruf ditolak', () => {
    expect(titleProblem('  ')).toBe('Jabatan wajib diisi')
    expect(titleProblem('Ketua {1}')).toBe('Jabatan tidak boleh memakai { atau }')
    expect(titleProblem('a'.repeat(201))).toBe('Maksimal 200 karakter')
    expect(titleProblem('a'.repeat(200))).toBeNull()
  })
})
