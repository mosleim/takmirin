import { FileUp, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/cn'

export interface FileDropzoneProps {
  onChange: (file: File | null) => void
  accept?: string
  /** Batas ukuran dalam byte. */
  maxSize?: number
  /** Buka kamera langsung di HP. */
  capture?: 'environment' | 'user'
  label?: string
  hint?: string
  disabled?: boolean
  className?: string
}

export function FileDropzone({
  onChange,
  accept,
  maxSize,
  capture,
  label = 'Pilih atau seret berkas ke sini',
  hint,
  disabled,
  className,
}: FileDropzoneProps) {
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [over, setOver] = useState(false)

  useEffect(() => {
    if (!file || !file.type.startsWith('image/') || typeof URL.createObjectURL !== 'function') {
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const pick = (f: File | undefined) => {
    if (!f) return
    if (maxSize && f.size > maxSize) {
      setError(`Ukuran berkas maksimal ${formatBytes(maxSize)}.`)
      return
    }
    setError(null)
    setFile(f)
    onChange(f)
  }
  const clear = () => {
    setFile(null)
    setError(null)
    if (input.current) input.current.value = ''
    onChange(null)
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    if (!disabled) pick(e.dataTransfer.files[0])
  }

  return (
    <div className={className}>
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          'flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors',
          over ? 'border-primary bg-primary-soft' : 'border-border bg-surface hover:bg-primary-soft',
          disabled && 'pointer-events-none opacity-60',
        )}
      >
        <FileUp aria-hidden className="size-7 text-primary" />
        <span className="text-base font-semibold">{label}</span>
        {hint && <span className="text-sm text-muted">{hint}</span>}
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={accept}
          capture={capture}
          disabled={disabled}
          onChange={(e) => pick(e.target.files?.[0])}
          className="sr-only"
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger-text">
          {error}
        </p>
      )}
      {file && (
        <div className="mt-3 flex items-center gap-3 rounded-md border border-border bg-surface p-2">
          {preview && <img src={preview} alt="Pratinjau berkas" className="size-14 rounded-sm object-cover" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{file.name}</p>
            <p className="text-xs text-muted tabular">{formatBytes(file.size)}</p>
          </div>
          <button
            type="button"
            onClick={clear}
            aria-label="Hapus berkas"
            className="grid size-11 place-items-center rounded-full text-muted hover:bg-primary-soft"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
      )}
    </div>
  )
}
