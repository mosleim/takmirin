import { Camera, ImageUp } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { BrandMark } from '@/components/more/BrandMark'
import { useUploadLogo } from '@/hooks/useOrganizationProfile'
import { formatBytes } from '@/lib/format'
import { fitImage, LOGO_MAX_BYTES } from './imageResize'

const ACCEPT = 'image/png,image/jpeg,image/webp'

/** Unggah logo dari kamera atau berkas, dengan pratinjau; tersimpan langsung setelah dipilih. */
export function LogoUploader({ logoUrl }: { logoUrl: string | null }) {
  const upload = useUploadLogo()
  const camId = useId()
  const fileId = useId()
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  const pick = async (picked: File | undefined) => {
    if (!picked) return
    setError(null)
    if (!ACCEPT.split(',').includes(picked.type)) return setError('Logo harus berupa gambar PNG, JPEG, atau WebP.')
    const file = await fitImage(picked)
    if (!file) return setError(`Gambar terlalu besar (maks. ${formatBytes(LOGO_MAX_BYTES)}). Pilih gambar yang lebih kecil.`)
    setPreview(URL.createObjectURL(file))
    try {
      await upload.mutateAsync({ data: { file } })
    } catch {
      setPreview(null) // toast ditangani hook
    }
  }

  const shown = preview ?? logoUrl
  const picker = (id: string, capture?: 'environment') => (
    <input
      id={id}
      type="file"
      accept={ACCEPT}
      capture={capture}
      className="sr-only"
      disabled={upload.isPending}
      onChange={(e) => {
        void pick(e.target.files?.[0])
        e.target.value = ''
      }}
    />
  )
  const btn =
    'inline-flex min-h-(--size-btn) cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-base font-semibold hover:bg-primary-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary has-[:disabled]:opacity-50'

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-white">
        {shown ? (
          <img src={shown} alt="Logo organisasi saat ini" className="size-full object-contain" />
        ) : (
          <BrandMark className="size-16" />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm text-muted">
          {shown ? 'Logo tampil di situs publik dan kop surat.' : 'Belum ada logo. Unggah agar tampil di situs publik dan kop surat.'}{' '}
          PNG, JPEG, atau WebP, maks. {formatBytes(LOGO_MAX_BYTES)}.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor={camId} className={btn}>
            <Camera aria-hidden className="size-5" />
            Ambil foto
            {picker(camId, 'environment')}
          </label>
          <label htmlFor={fileId} className={btn}>
            <ImageUp aria-hidden className="size-5" />
            Pilih berkas
            {picker(fileId)}
          </label>
        </div>
        {upload.isPending && <p className="text-sm text-muted">Mengunggah logo…</p>}
        {error && (
          <p role="alert" className="text-sm font-medium text-danger-text">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
