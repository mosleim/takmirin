import { Eraser, ImageUp, PenLine, Save } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { SignaturePad } from '@/components/dokumen/SignaturePad'
import type { SignaturePadHandle } from '@/components/dokumen/SignaturePad'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { useCan } from '@/hooks/useCan'
import { useMySignature, useUploadMySignature } from '@/hooks/useSignature'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'

const MAX_BYTES = 300 * 1024

type Mode = 'gambar' | 'unggah'

/**
 * Panel tanda tangan di /profil: gambar langsung di kanvas (sentuh) atau unggah PNG; menampilkan tanda
 * tangan saat ini. Hanya untuk pengguna dengan izin `documents:sign`.
 */
export function ProfileSignaturePanel() {
  const can = useCan('documents:sign')
  const query = useMySignature(can)
  const upload = useUploadMySignature()
  const pad = useRef<SignaturePadHandle>(null)
  const fileId = useId()
  const [mode, setMode] = useState<Mode>('gambar')
  const [editing, setEditing] = useState(false)
  const [hasInk, setHasInk] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!can) return null
  const info = query.data?.data
  const showEditor = editing || (!query.isLoading && !query.error && !info?.has_signature)

  const send = async (file: Blob, name: string) => {
    setError(null)
    try {
      await upload.mutateAsync({ data: { file: new File([file], name, { type: 'image/png' }) } })
      setEditing(false)
      setHasInk(false)
    } catch {
      /* toast ditangani hook */
    }
  }

  const saveDrawing = async () => {
    const blob = await pad.current?.toPng()
    if (!blob) return setError('Gambar tanda tangan terlebih dahulu.')
    if (blob.size > MAX_BYTES) return setError(`Gambar terlalu besar (maks. ${formatBytes(MAX_BYTES)}). Ulangi dengan goresan lebih sederhana.`)
    await send(blob, 'tanda-tangan.png')
  }

  const pickFile = (f: File | undefined) => {
    if (!f) return
    if (f.type !== 'image/png') return setError('Tanda tangan harus berupa berkas PNG.')
    if (f.size > MAX_BYTES) return setError(`Ukuran berkas maksimal ${formatBytes(MAX_BYTES)}.`)
    void send(f, f.name)
  }

  const tab = (m: Mode) =>
    cn(
      'inline-flex min-h-(--size-btn) flex-1 items-center justify-center gap-2 rounded-md px-3 text-base font-semibold transition-colors',
      mode === m ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-primary-soft',
    )

  return (
    <Card role="region" aria-labelledby="ttd-title" className="space-y-4">
      <div>
        <h2 id="ttd-title" className="flex items-center gap-2 text-lg font-semibold">
          <PenLine aria-hidden className="size-5 text-primary" />
          Tanda tangan
        </h2>
        <p className="mt-1 text-sm text-muted">
          Dipakai saat Anda menandatangani dokumen. Gambar dengan jari di kanvas, atau unggah PNG transparan
          (maks. {formatBytes(MAX_BYTES)}).
        </p>
      </div>

      {query.isLoading ? (
        <Skeleton aria-label="Memuat tanda tangan" className="h-32 w-full" />
      ) : query.error ? (
        <ErrorState title="Tanda tangan tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        info?.has_signature &&
        info.url && (
          <figure className="rounded-md border border-border bg-white p-3">
            <img src={info.url} alt="Tanda tangan Anda saat ini" className="mx-auto max-h-28 object-contain" />
            <figcaption className="mt-2 text-center text-xs text-neutral-600">Tanda tangan saat ini</figcaption>
          </figure>
        )
      )}

      {showEditor ? (
        <div className="space-y-3">
          <div role="tablist" aria-label="Cara membuat tanda tangan" className="flex gap-1 rounded-md border border-border p-1">
            <button type="button" role="tab" aria-selected={mode === 'gambar'} className={tab('gambar')} onClick={() => { setMode('gambar'); setError(null) }}>
              <PenLine aria-hidden className="size-5" />
              Gambar
            </button>
            <button type="button" role="tab" aria-selected={mode === 'unggah'} className={tab('unggah')} onClick={() => { setMode('unggah'); setHasInk(false); setError(null) }}>
              <ImageUp aria-hidden className="size-5" />
              Unggah
            </button>
          </div>

          {mode === 'gambar' ? (
            <>
              <SignaturePad ref={pad} onInkChange={setHasInk} />
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" size="lg" disabled={!hasInk || upload.isPending} onClick={() => pad.current?.clear()}>
                  <Eraser aria-hidden className="size-5" />
                  Hapus
                </Button>
                <Button size="lg" disabled={!hasInk} loading={upload.isPending} onClick={() => void saveDrawing()}>
                  <Save aria-hidden className="size-5" />
                  Simpan
                </Button>
              </div>
            </>
          ) : (
            <label
              htmlFor={fileId}
              className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border bg-surface px-4 py-6 text-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary hover:bg-primary-soft"
            >
              <ImageUp aria-hidden className="size-7 text-primary" />
              <span className="text-base font-semibold">Pilih berkas PNG tanda tangan</span>
              <span className="text-sm text-muted">Latar transparan, maksimal {formatBytes(MAX_BYTES)}</span>
              <input
                id={fileId}
                type="file"
                accept="image/png"
                className="sr-only"
                disabled={upload.isPending}
                onChange={(e) => {
                  pickFile(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
          )}

          {error && (
            <p role="alert" className="text-sm font-medium text-danger-text">
              {error}
            </p>
          )}
          {editing && (
            <Button variant="ghost" block onClick={() => { setEditing(false); setError(null) }}>
              Batal
            </Button>
          )}
        </div>
      ) : (
        info?.has_signature && (
          <Button variant="secondary" size="lg" block onClick={() => setEditing(true)}>
            <PenLine aria-hidden className="size-5" />
            Ganti tanda tangan
          </Button>
        )
      )}
    </Card>
  )
}
