import { Download, FileText, Paperclip, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { FileDropzone } from '@/components/ui/FileDropzone'
import { Input } from '@/components/ui/Input'
import { useKajianMutations } from '@/hooks/useKajian'
import type { KajianMaterial } from './types'

const MAX_MATERIAL = 20 * 1024 * 1024

/** Daftar materi kajian (unduh) + tambah/hapus untuk penulis. */
export function MaterialSection({ kajianId, materials, canEdit }: { kajianId: string; materials: KajianMaterial[]; canEdit: boolean }) {
  const { addMaterial, removeMaterial } = useKajianMutations()
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [removing, setRemoving] = useState<KajianMaterial | null>(null)

  const close = () => {
    setAdding(false)
    setTitle('')
    setFile(null)
  }

  return (
    <section aria-labelledby="materi-h" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="materi-h" className="text-lg font-bold">
          Materi
        </h2>
        {canEdit && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <Paperclip aria-hidden className="size-5" />
            Tambah materi
          </Button>
        )}
      </div>
      {materials.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
          Belum ada materi. {canEdit ? 'Unggah slide, catatan, atau dokumen pendukung kajian.' : ''}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {materials.map((m) => (
            <li key={m.file_id} className="flex items-center gap-2 pl-3">
              <FileText aria-hidden className="size-5 shrink-0 text-primary" />
              <a
                href={m.url}
                download
                className="flex min-h-14 min-w-0 flex-1 items-center gap-2 py-2 text-base font-semibold"
                aria-label={`Unduh materi ${m.title}`}
              >
                <span className="min-w-0 flex-1 break-words">{m.title}</span>
                <Download aria-hidden className="size-5 shrink-0 text-muted" />
              </a>
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Hapus materi ${m.title}`}
                  onClick={() => setRemoving(m)}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-danger-text hover:bg-danger-soft"
                >
                  <Trash2 aria-hidden className="size-5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <BottomSheet
        open={adding}
        onClose={close}
        title="Tambah materi"
        footer={
          <>
            <Button
              size="lg"
              disabled={!file || !title.trim()}
              loading={addMaterial.isPending}
              onClick={async () => {
                if (!file) return
                try {
                  await addMaterial.mutateAsync({ id: kajianId, data: { file, title: title.trim() } })
                  close()
                } catch {
                  /* toast ditangani hook */
                }
              }}
            >
              Unggah materi
            </Button>
            <Button variant="secondary" size="lg" onClick={close} disabled={addMaterial.isPending}>
              Batal
            </Button>
          </>
        }
      >
        <div className="space-y-4 pb-2">
          <FormField label="Judul materi" required>
            <Input autoComplete="off" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contoh: Slide Tafsir Al-Kahfi" />
          </FormField>
          <FileDropzone onChange={setFile} maxSize={MAX_MATERIAL} label="Pilih berkas materi" hint="PDF, dokumen, atau gambar. Maks. 20 MB." />
        </div>
      </BottomSheet>

      <ConfirmDialog
        open={!!removing}
        title="Hapus materi ini?"
        description={`Materi "${removing?.title ?? ''}" tidak lagi dapat diunduh. Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, hapus"
        loading={removeMaterial.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return
          try {
            await removeMaterial.mutateAsync({ id: kajianId, fileId: removing.file_id })
            setRemoving(null)
          } catch {
            /* toast ditangani hook */
          }
        }}
      />
    </section>
  )
}
