import { Camera, FileText, Paperclip, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { formatBytes } from '@/lib/format'

export const MAX_DOC_SIZE = 20 * 1024 * 1024
const ACCEPT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]
const ACCEPT = ACCEPT_TYPES.join(',')

export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

function Thumb({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null)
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
    <img src={url} alt={`Pratinjau ${file.name}`} className="size-14 shrink-0 rounded-sm object-cover" />
  ) : (
    <span className="grid size-14 shrink-0 place-items-center rounded-sm bg-primary-soft text-primary">
      <FileText aria-hidden className="size-6" />
    </span>
  )
}

/** Pemilih satu berkas dokumen: kamera (foto dokumen fisik) atau berkas (PDF, gambar, Word, Excel; maks. 20 MB). */
export function DocumentFilePicker({
  file,
  onChange,
  disabled,
  error,
}: {
  file: File | null
  onChange: (f: File | null) => void
  disabled?: boolean
  error?: string
}) {
  const camId = useId()
  const fileId = useId()
  const [problem, setProblem] = useState<string | null>(null)

  const pick = (f: File | undefined) => {
    if (!f) return
    if (f.size > MAX_DOC_SIZE) return setProblem(`Ukuran berkas maksimal ${formatBytes(MAX_DOC_SIZE)}.`)
    if (!ACCEPT_TYPES.includes(f.type) && !isPdf(f))
      return setProblem('Jenis berkas tidak didukung. Gunakan PDF, JPG, PNG, Word, atau Excel.')
    setProblem(null)
    onChange(f)
  }
  const btn =
    'inline-flex min-h-(--size-btn) cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-base font-semibold text-text transition-colors hover:bg-primary-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary'
  const off = disabled ? 'pointer-events-none opacity-50' : ''
  const msg = problem ?? error

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label htmlFor={camId} className={`${btn} ${off}`}>
          <Camera aria-hidden className="size-5 text-primary" />
          Foto dokumen
          <input
            id={camId}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={disabled}
            onChange={(e) => {
              pick(e.target.files?.[0])
              e.target.value = ''
            }}
            className="sr-only"
          />
        </label>
        <label htmlFor={fileId} className={`${btn} ${off}`}>
          <Paperclip aria-hidden className="size-5 text-primary" />
          Pilih berkas
          <input
            id={fileId}
            type="file"
            accept={ACCEPT}
            disabled={disabled}
            onChange={(e) => {
              pick(e.target.files?.[0])
              e.target.value = ''
            }}
            className="sr-only"
          />
        </label>
      </div>
      <p className="text-sm text-muted">
        PDF untuk dokumen yang akan ditandatangani. Berkas lain disimpan sebagai arsip. Maksimal 20 MB.
      </p>
      {msg && (
        <p role="alert" className="text-sm font-medium text-danger-text">
          {msg}
        </p>
      )}
      {file && (
        <div className="flex items-center gap-3 rounded-md border border-border bg-surface p-2">
          <Thumb file={file} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{file.name}</p>
            <p className="text-xs text-muted tabular">{formatBytes(file.size)}</p>
          </div>
          <button
            type="button"
            aria-label={`Hapus ${file.name}`}
            disabled={disabled}
            onClick={() => onChange(null)}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-primary-soft"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
      )}
    </div>
  )
}
