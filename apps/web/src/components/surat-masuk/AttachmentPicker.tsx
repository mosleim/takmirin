import { Camera, FileText, Paperclip, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { formatBytes } from '@/lib/format'
import { MAX_ATTACHMENTS, MAX_FILE_SIZE } from './letterSchema'

const ACCEPT = 'application/pdf,image/jpeg,image/png'
const OK_TYPES = ACCEPT.split(',')

export interface AttachmentPickerProps {
  files: File[]
  onChange: (files: File[]) => void
  /** Jumlah lampiran yang sudah tersimpan (ikut dihitung terhadap batas). */
  existing?: number
  disabled?: boolean
}

function Thumb({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null)
  // dibuat di efek (bukan useMemo) agar aman terhadap StrictMode yang menjalankan cleanup lebih dulu
  useEffect(() => {
    if (!file.type.startsWith('image/') || typeof URL.createObjectURL !== 'function') {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return url ? (
    <img
      src={url}
      alt={`Pratinjau ${file.name}`}
      className="size-14 shrink-0 rounded-sm object-cover"
    />
  ) : (
    <span className="grid size-14 shrink-0 place-items-center rounded-sm bg-primary-soft text-primary">
      <FileText aria-hidden className="size-6" />
    </span>
  )
}

/**
 * Pemilih lampiran multi-berkas: tombol kamera (`capture="environment"`, foto surat fisik langsung) dan
 * tombol pilih berkas (galeri/PDF). Pratinjau gambar; PDF tampil ikon. Batas 10 berkas, 10 MB, pdf/jpg/png.
 */
export function AttachmentPicker({
  files,
  onChange,
  existing = 0,
  disabled,
}: AttachmentPickerProps) {
  const camId = useId()
  const fileId = useId()
  const [error, setError] = useState<string | null>(null)
  const room = MAX_ATTACHMENTS - existing - files.length

  const add = (list: FileList | null) => {
    if (!list) return
    const next: File[] = []
    let problem: string | null = null
    for (const f of Array.from(list)) {
      if (!OK_TYPES.includes(f.type)) problem = `"${f.name}" ditolak: hanya PDF, JPG, atau PNG.`
      else if (f.size > MAX_FILE_SIZE)
        problem = `"${f.name}" ditolak: ukuran maksimal ${formatBytes(MAX_FILE_SIZE)}.`
      else if (next.length >= room) problem = `Maksimal ${MAX_ATTACHMENTS} lampiran per surat.`
      else next.push(f)
    }
    setError(problem)
    if (next.length) onChange([...files, ...next])
  }

  const btn =
    'inline-flex min-h-(--size-btn) cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-base font-semibold text-text transition-colors hover:bg-primary-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary'
  const off = disabled || room <= 0

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label htmlFor={camId} className={`${btn} ${off ? 'pointer-events-none opacity-50' : ''}`}>
          <Camera aria-hidden className="size-5 text-primary" />
          Foto surat
          <input
            id={camId}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={off}
            onChange={(e) => {
              add(e.target.files)
              e.target.value = ''
            }}
            className="sr-only"
          />
        </label>
        <label htmlFor={fileId} className={`${btn} ${off ? 'pointer-events-none opacity-50' : ''}`}>
          <Paperclip aria-hidden className="size-5 text-primary" />
          Pilih berkas
          <input
            id={fileId}
            type="file"
            accept={ACCEPT}
            multiple
            disabled={off}
            onChange={(e) => {
              add(e.target.files)
              e.target.value = ''
            }}
            className="sr-only"
          />
        </label>
      </div>
      <p className="text-sm text-muted">PDF, JPG, atau PNG, maksimal 10 MB per berkas.</p>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger-text">
          {error}
        </p>
      )}
      {files.length > 0 && (
        <ul aria-label="Lampiran yang akan diunggah" className="space-y-2">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${f.size}-${i}`}
              className="flex items-center gap-3 rounded-md border border-border bg-surface p-2"
            >
              <Thumb file={f} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{f.name}</p>
                <p className="text-xs text-muted tabular">{formatBytes(f.size)}</p>
              </div>
              <button
                type="button"
                aria-label={`Hapus ${f.name}`}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-primary-soft"
              >
                <X aria-hidden className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
