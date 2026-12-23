import { EditorContent, useEditor } from '@tiptap/react'
import type { Editor } from '@tiptap/react'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Braces,
  Heading2,
  Heading3,
  Italic,
  LayoutTemplate,
  List,
  ListOrdered,
  Redo2,
  Table2,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { cn } from '@/lib/cn'
import { extensions, insertBlock } from './blocks'
import { BlockSheet } from './BlockSheet'
import { PLACEHOLDERS } from './labels'
import './RichTextEditor.css'

interface ToolButton {
  key: string
  label: string
  icon?: ReactNode
  text?: string
  active?: boolean
  disabled?: boolean
  run: () => void
}

const btn =
  'inline-flex min-h-(--size-btn) min-w-(--size-btn) shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-semibold text-text transition-colors hover:bg-primary-soft disabled:opacity-40 disabled:hover:bg-transparent aria-pressed:bg-primary-soft aria-pressed:text-primary'

/** HTML editor; '' bila kosong. Tiptap menganggap tabel bersel kosong "kosong" juga, padahal harus disimpan. */
function editorHtml(editor: Editor) {
  const html = editor.getHTML()
  return editor.isEmpty && !html.includes('<table') ? '' : html
}

/** Posisi atas visual viewport saat keyboard virtual menggeser tampilan; 0 bila tidak ada pergeseran. */
function useVisualViewportOffset(active: boolean) {
  const [offset, setOffset] = useState(0)
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null
    if (!active || !vv) return
    const sync = () => setOffset(Math.max(0, Math.round(vv.offsetTop)))
    sync()
    vv.addEventListener('resize', sync)
    vv.addEventListener('scroll', sync)
    return () => {
      vv.removeEventListener('resize', sync)
      vv.removeEventListener('scroll', sync)
      setOffset(0)
    }
  }, [active])
  return offset
}

function Toolbar({
  editor,
  onInsert,
  onBlock,
}: {
  editor: Editor
  onInsert: () => void
  onBlock: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [rover, setRover] = useState('insert')
  const [focused, setFocused] = useState(false)
  const vvTop = useVisualViewportOffset(focused)
  const inTable = editor.isActive('table')
  const chain = () => editor.chain().focus()
  const align = (a: 'left' | 'center' | 'right' | 'justify') => chain().setTextAlign(a).run()

  const groups: ToolButton[][] = [
    [
      {
        key: 'insert',
        label: 'Sisipkan placeholder',
        icon: <Braces />,
        text: 'Sisipkan',
        run: onInsert,
      },
      {
        key: 'block',
        label: 'Sisipkan blok',
        icon: <LayoutTemplate />,
        text: 'Blok',
        disabled: inTable,
        run: onBlock,
      },
    ],
    [
      {
        key: 'undo',
        label: 'Urungkan',
        icon: <Undo2 />,
        disabled: !editor.can().undo(),
        run: () => chain().undo().run(),
      },
      {
        key: 'redo',
        label: 'Ulangi',
        icon: <Redo2 />,
        disabled: !editor.can().redo(),
        run: () => chain().redo().run(),
      },
    ],
    [
      {
        key: 'bold',
        label: 'Tebal',
        icon: <Bold />,
        active: editor.isActive('bold'),
        run: () => chain().toggleBold().run(),
      },
      {
        key: 'italic',
        label: 'Miring',
        icon: <Italic />,
        active: editor.isActive('italic'),
        run: () => chain().toggleItalic().run(),
      },
      {
        key: 'underline',
        label: 'Garis bawah',
        icon: <UnderlineIcon />,
        active: editor.isActive('underline'),
        run: () => chain().toggleUnderline().run(),
      },
    ],
    [
      {
        key: 'h2',
        label: 'Judul',
        icon: <Heading2 />,
        active: editor.isActive('heading', { level: 2 }),
        run: () => chain().toggleHeading({ level: 2 }).run(),
      },
      {
        key: 'h3',
        label: 'Subjudul',
        icon: <Heading3 />,
        active: editor.isActive('heading', { level: 3 }),
        run: () => chain().toggleHeading({ level: 3 }).run(),
      },
      {
        key: 'ul',
        label: 'Daftar butir',
        icon: <List />,
        active: editor.isActive('bulletList'),
        run: () => chain().toggleBulletList().run(),
      },
      {
        key: 'ol',
        label: 'Daftar bernomor',
        icon: <ListOrdered />,
        active: editor.isActive('orderedList'),
        run: () => chain().toggleOrderedList().run(),
      },
    ],
    [
      {
        key: 'left',
        label: 'Rata kiri',
        icon: <AlignLeft />,
        active: editor.isActive({ textAlign: 'left' }),
        run: () => align('left'),
      },
      {
        key: 'center',
        label: 'Rata tengah',
        icon: <AlignCenter />,
        active: editor.isActive({ textAlign: 'center' }),
        run: () => align('center'),
      },
      {
        key: 'right',
        label: 'Rata kanan',
        icon: <AlignRight />,
        active: editor.isActive({ textAlign: 'right' }),
        run: () => align('right'),
      },
      {
        key: 'justify',
        label: 'Rata kiri-kanan',
        icon: <AlignJustify />,
        active: editor.isActive({ textAlign: 'justify' }),
        run: () => align('justify'),
      },
    ],
    [
      {
        key: 'table',
        label: 'Sisipkan tabel',
        icon: <Table2 />,
        disabled: inTable,
        run: () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
      ...(inTable
        ? [
            {
              key: 'row+',
              label: 'Tambah baris',
              text: '+ Baris',
              run: () => chain().addRowAfter().run(),
            },
            {
              key: 'col+',
              label: 'Tambah kolom',
              text: '+ Kolom',
              run: () => chain().addColumnAfter().run(),
            },
            {
              key: 'row-',
              label: 'Hapus baris',
              text: '− Baris',
              run: () => chain().deleteRow().run(),
            },
            {
              key: 'col-',
              label: 'Hapus kolom',
              text: '− Kolom',
              run: () => chain().deleteColumn().run(),
            },
            {
              key: 'tbl-',
              label: 'Hapus tabel',
              text: 'Hapus tabel',
              run: () => chain().deleteTable().run(),
            },
          ]
        : []),
    ],
  ]
  const all = groups.flat()
  const roverKey = all.some((b) => b.key === rover) ? rover : all[0].key

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [
      ...(ref.current?.querySelectorAll<HTMLButtonElement>('button[data-tb]') ?? []),
    ].filter((b) => !b.disabled)
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    const next =
      e.key === 'ArrowRight'
        ? i + 1
        : e.key === 'ArrowLeft'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? items.length - 1
              : null
    if (next === null) return
    e.preventDefault()
    items[(next + items.length) % items.length]?.focus()
  }

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Pemformatan teks"
      onKeyDown={onKeyDown}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={() => setFocused(false)}
      style={{ top: vvTop > 0 ? vvTop : 'var(--size-top-bar)' }}
      className="scrollbar-none sticky z-10 flex items-center gap-0.5 overflow-x-auto rounded-t-md border-b border-border bg-surface px-1 py-1"
    >
      {groups.map((g, gi) => (
        <div
          key={gi}
          role="group"
          className="flex shrink-0 items-center gap-0.5 border-r border-border pr-1 last:border-r-0 last:pr-0"
        >
          {g.map((b) => (
            <button
              key={b.key}
              type="button"
              data-tb
              aria-label={b.label}
              aria-pressed={b.active === undefined ? undefined : b.active}
              disabled={b.disabled}
              tabIndex={b.key === roverKey ? 0 : -1}
              onFocus={() => setRover(b.key)}
              // jangan mencuri fokus/seleksi dari editor (keyboard virtual tetap terbuka)
              onMouseDown={(e) => e.preventDefault()}
              onClick={b.run}
              className={cn(btn, b.text && 'px-3', '[&_svg]:size-5')}
            >
              {b.icon}
              {b.text && <span>{b.text}</span>}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}

export interface RichTextEditorProps {
  /** HTML isi surat. Perubahan dari luar (mis. templat) menggantikan isi editor. */
  value: string
  onChange?: (html: string) => void
  /** Hanya tampil (tanpa toolbar), dipakai pada detail surat. */
  readOnly?: boolean
  disabled?: boolean
  /** Nama aksesibel area ketik. */
  label?: string
  invalid?: boolean
  describedBy?: string
  className?: string
  /** Entri tambahan menu "Sisipkan" (isian khusus templat). */
  extraPlaceholders?: { name: string; label: string; hint: string }[]
}

/**
 * Editor isi surat (Tiptap). Toolbar lengket di atas area ketik (tetap terlihat saat keyboard virtual terbuka),
 * discroll mendatar dengan tombol >= 44 px. Hasil HTML hanya memuat elemen yang lolos sanitasi backend.
 */
export function RichTextEditor({
  value,
  onChange,
  readOnly = false,
  disabled = false,
  label = 'Isi surat',
  invalid,
  describedBy,
  className,
  extraPlaceholders = [],
}: RichTextEditorProps) {
  const [insertOpen, setInsertOpen] = useState(false)
  const [blockOpen, setBlockOpen] = useState(false)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })
  const editable = !readOnly && !disabled

  const editor = useEditor({
    extensions,
    content: value,
    editable,
    editorProps: {
      attributes: {
        class: 'rte-content',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        ...(invalid ? { 'aria-invalid': 'true' } : {}),
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
      },
    },
    onUpdate: ({ editor: ed }) => onChangeRef.current?.(editorHtml(ed)),
  })

  useEffect(() => {
    editor?.setEditable(editable)
  }, [editor, editable])

  // sinkronkan perubahan dari luar (templat, reset) tanpa memicu onUpdate
  useEffect(() => {
    if (!editor) return
    const current = editorHtml(editor)
    if (value !== current) editor.commands.setContent(value, false)
  }, [editor, value])

  /**
   * Sesudah sheet ditutup. Bukan `commands.focus()`: <dialog> sudah mengembalikan fokus ke editor, sehingga
   * Tiptap tidak memulihkan seleksi DOM dan ketikan berikutnya hilang.
   */
  const refocus = () => requestAnimationFrame(() => editor?.view.focus())

  const insert = (name: string) => {
    setInsertOpen(false)
    editor?.commands.insertContent(`{{${name}}}`)
    refocus()
  }

  const insertLayout = (html: string) => {
    setBlockOpen(false)
    if (editor) insertBlock(editor, html)
    refocus()
  }

  if (!editor) return null
  return (
    <div className={cn(readOnly && 'rte-readonly', className)}>
      {readOnly ? (
        <EditorContent editor={editor} />
      ) : (
        <div
          className={cn(
            'rounded-md border bg-surface focus-within:ring-2 focus-within:ring-primary/30',
            invalid ? 'border-danger' : 'border-border focus-within:border-primary',
            disabled && 'opacity-60',
          )}
        >
          {editable && (
            <Toolbar
              editor={editor}
              onInsert={() => setInsertOpen(true)}
              onBlock={() => setBlockOpen(true)}
            />
          )}
          <EditorContent editor={editor} />
        </div>
      )}
      {!readOnly && (
        <BlockSheet open={blockOpen} onClose={() => setBlockOpen(false)} onInsert={insertLayout} />
      )}
      {!readOnly && (
        <BottomSheet
          open={insertOpen}
          onClose={() => setInsertOpen(false)}
          title="Sisipkan placeholder"
          description="Placeholder diganti otomatis saat PDF dibuat."
        >
          <ul className="divide-y divide-border pb-2">
            {[...extraPlaceholders, ...PLACEHOLDERS].map((p) => (
              <li key={p.name}>
                <button
                  type="button"
                  onClick={() => insert(p.name)}
                  className="flex min-h-(--size-btn) w-full flex-col items-start justify-center px-1 py-2 text-left hover:bg-primary-soft"
                >
                  <span className="font-semibold">
                    {p.label}{' '}
                    <code className="ml-1 text-sm font-normal break-all text-primary">{`{{${p.name}}}`}</code>
                  </span>
                  <span className="text-sm text-muted">{p.hint}</span>
                </button>
              </li>
            ))}
          </ul>
        </BottomSheet>
      )}
    </div>
  )
}
