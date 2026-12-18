import { Camera, ImageUp } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useKajianMutations } from '@/hooks/useKajian'
import { formatBytes } from '@/lib/format'
import { fitPoster, POSTER_MAX_BYTES } from './posterImage'

const ACCEPT = 'image/png,image/jpeg,image/webp'

/** Poster kajian + unggah dari kamera atau berkas (langsung tersimpan setelah dipilih). Tampilan saja bila `canEdit` false. */
export function PosterUploader({ kajianId, posterUrl, title, canEdit }: { kajianId: string; posterUrl: string | null; title: string; canEdit: boolean }) {
  const { uploadPoster } = useKajianMutations()
  const camId = useId()
  const fileId = useId()
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  const pick = async (picked: File | undefined) => {
    if (!picked) return
    setError(null)
    if (!ACCEPT.split(',').includes(picked.type)) return setError('Poster harus berupa gambar PNG, JPEG, atau WebP.')
    const file = await fitPoster(picked)
    if (!file) return setError(`Gambar terlalu besar (maks. ${formatBytes(POSTER_MAX_BYTES)}). Pilih gambar yang lebih kecil.`)
    setPreview(URL.createObjectURL(file))
    try {
      await uploadPoster.mutateAsync({ id: kajianId, data: { file } })
    } catch {
      setPreview(null) // toast ditangani hook
    }
  }

  const shown = preview ?? posterUrl
  const picker = (id: string, capture?: 'environment') => (
    <input
      id={id}
      type="file"
      accept={ACCEPT}
      capture={capture}
      className="sr-only"
      disabled={uploadPoster.isPending}
      onChange={(e) => {
        void pick(e.target.files?.[0])
        e.target.value = ''
      }}
    />
  )
  const btn =
    'inline-flex min-h-(--size-btn) flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-base font-semibold hover:bg-primary-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary has-[:disabled]:opacity-50'

  return (
    <div className="space-y-3">
      {shown ? (
        <img src={shown} alt={`Poster kajian ${title}`} className="max-h-96 w-full rounded-lg border border-border bg-bg object-contain" />
      ) : (
        <div className="grid min-h-40 place-items-center rounded-lg border-2 border-dashed border-border bg-bg px-4 py-8 text-center">
          <p className="max-w-xs text-sm text-muted">
            {canEdit ? 'Belum ada poster. Ambil foto atau pilih gambar poster kajian.' : 'Belum ada poster untuk kajian ini.'}
          </p>
        </div>
      )}
      {canEdit && (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor={camId} className={btn}>
              <Camera aria-hidden className="size-5" />
              Ambil foto
              {picker(camId, 'environment')}
            </label>
            <label htmlFor={fileId} className={btn}>
              <ImageUp aria-hidden className="size-5" />
              {shown ? 'Ganti poster' : 'Pilih gambar'}
              {picker(fileId)}
            </label>
          </div>
          <p className="text-sm text-muted">PNG, JPEG, atau WebP, maks. {formatBytes(POSTER_MAX_BYTES)}. Poster tampil di situs publik.</p>
          {uploadPoster.isPending && (
            <p role="status" className="text-sm font-semibold text-primary">
              Mengunggah poster...
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-danger-text">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  )
}
