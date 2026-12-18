import { Download, FileText, Trash2 } from 'lucide-react'
import { formatBytes } from '@/lib/format'
import type { LetterAttachment } from './types'

export interface AttachmentListProps {
  items: LetterAttachment[]
  onRemove?: (a: LetterAttachment) => void
}

const link =
  'grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-primary-soft hover:text-primary'

/** Lampiran tersimpan: gambar tampil pratinjau, PDF tampil ikon; ketuk gambar/ikon untuk membuka di tab baru, atau unduh. */
export function AttachmentList({ items, onRemove }: AttachmentListProps) {
  return (
    <ul aria-label="Lampiran surat" className="space-y-2">
      {items.map((a) => (
        <li
          key={a.id}
          className="flex items-center gap-3 rounded-md border border-border bg-surface p-2"
        >
          <a
            href={a.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Buka ${a.original_name}`}
            className="shrink-0"
          >
            {a.mime_type.startsWith('image/') ? (
              <img
                src={a.url}
                alt=""
                loading="lazy"
                className="size-14 rounded-sm bg-bg object-cover"
              />
            ) : (
              <span className="grid size-14 place-items-center rounded-sm bg-primary-soft text-primary">
                <FileText aria-hidden className="size-6" />
              </span>
            )}
          </a>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{a.original_name}</p>
            <p className="text-xs text-muted tabular">{formatBytes(a.size_bytes)}</p>
          </div>
          <a
            href={a.url}
            download={a.original_name}
            aria-label={`Unduh ${a.original_name}`}
            className={link}
          >
            <Download aria-hidden className="size-5" />
          </a>
          {onRemove && (
            <button
              type="button"
              aria-label={`Hapus ${a.original_name}`}
              onClick={() => onRemove(a)}
              className={`${link} hover:text-danger-text`}
            >
              <Trash2 aria-hidden className="size-5" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
