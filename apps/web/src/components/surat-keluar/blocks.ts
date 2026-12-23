import type { Editor } from '@tiptap/react'
import Table from '@tiptap/extension-table'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import TableRow from '@tiptap/extension-table-row'
import TextAlign from '@tiptap/extension-text-align'
import Underline from '@tiptap/extension-underline'
import StarterKit from '@tiptap/starter-kit'

// Blok tata letak = tabel biasa ber-atribut data-layout; lebar dan garisnya diatur CSS per jenis
// (pdf.layoutCSS di backend, RichTextEditor.css di editor). Sanitizer server hanya meloloskan empat nilai ini.
const LAYOUTS = ['kepala', 'baris', 'polos', 'ttd'] as const
type Layout = (typeof LAYOUTS)[number]

const LayoutTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      layout: {
        default: null,
        parseHTML: (el) => LAYOUTS.find((l) => l === el.getAttribute('data-layout')) ?? null,
        renderHTML: (attrs) => (attrs.layout ? { 'data-layout': attrs.layout as string } : {}),
      },
    }
  },
})

// Hanya elemen yang lolos sanitasi backend (internal/platform/sanitize): p, br, strong, em, u, s, ul, ol, li,
// h1-h4, blockquote, tabel, hr; style hanya text-align. Kode/blok kode dimatikan karena akan dibuang server.
export const extensions = [
  StarterKit.configure({ code: false, codeBlock: false, heading: { levels: [1, 2, 3] } }),
  Underline,
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  LayoutTable.configure({ resizable: false }),
  TableRow,
  TableHeader,
  TableCell,
]

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const p = (text: string) => `<p>${text}</p>`
// baris kosong harus memuat <br>: <p></p> menyusut habis di PDF (margin paragraf dalam blok = 0)
const BLANK = '<p><br></p>'

const table = (layout: Layout, rows: string[][]) =>
  `<table data-layout="${layout}"><tbody>${rows
    .map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`

const labelRows = (rows: [string, string][]) =>
  table(
    'baris',
    rows.map(([label, value]) => [p(label), p(':'), p(value)]),
  )

export const kepalaBlock = () =>
  table('kepala', [
    [
      labelRows([
        ['Nomor', '{{nomor}}'],
        ['Lampiran', '-'],
        ['Perihal', '{{perihal}}'],
      ]),
      p('{{tanggal}}') + p('Kepada Yth.') + p('{{penerima}}') + p('di Tempat'),
    ],
  ])

export const barisBlock = () =>
  labelRows([
    ['Hari/Tanggal', ''],
    ['Waktu', ''],
    ['Tempat', ''],
  ])

export const polosBlock = () =>
  table('polos', [
    [p(''), p('')],
    [p(''), p('')],
  ])

export const MAX_TITLE = 200

/** Jabatan seperti dicocokkan server: deretan spasi diringkas. */
const normalizeTitle = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Alasan jabatan tidak bisa dirujuk lewat `{{nama:...}}`, atau null. */
export function titleProblem(title: string): string | null {
  const t = normalizeTitle(title)
  if (!t) return 'Jabatan wajib diisi'
  if (/[{}]/.test(t)) return 'Jabatan tidak boleh memakai { atau }'
  if ([...t].length > MAX_TITLE) return `Maksimal ${MAX_TITLE} karakter`
  return null
}

/** Satu kolom per jabatan: teks jabatan, ruang tanda tangan basah, lalu nama pemegangnya. */
export const ttdBlock = (titles: string[]) =>
  table('ttd', [
    titles.map((raw) => {
      const title = esc(normalizeTitle(raw))
      return p(title) + BLANK.repeat(3) + p(`{{nama:${title}}}`)
    }),
  ])

/** Sisipkan blok di kursor, diikuti paragraf kosong agar bisa lanjut mengetik di bawahnya. */
export const insertBlock = (editor: Editor, block: string) =>
  editor.commands.insertContent(`${block}<p></p>`)
