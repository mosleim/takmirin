import { Lock, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useSetDocumentSigners, useStartDocumentSigning } from '@/hooks/useDocuments'
import { SignerPicker } from './SignerPicker'
import type { PickedSigner } from './SignerPicker'

/**
 * Langkah "Atur penandatangan" untuk dokumen draf: pilih + urutkan penandatangan, lalu "Mulai proses TTD"
 * (dengan konfirmasi bahwa dokumen akan terkunci). Dipakai di /dokumen/baru dan detail dokumen draf.
 */
export function SignerSetup({
  documentId,
  initial,
  onStarted,
}: {
  documentId: string
  initial: PickedSigner[]
  onStarted?: () => void
}) {
  const [picked, setPicked] = useState<PickedSigner[]>(initial)
  const [confirm, setConfirm] = useState(false)
  const setSigners = useSetDocumentSigners()
  const start = useStartDocumentSigning()
  const busy = setSigners.isPending || start.isPending
  const ids = picked.map((p) => p.userId)

  return (
    <>
      <Card className="space-y-4">
        <p className="flex gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning-text">
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            Setelah proses TTD dimulai, dokumen terkunci: berkas, judul, dan daftar penandatangan tidak
            dapat diubah, dan dokumen tidak dapat dihapus.
          </span>
        </p>
        <SignerPicker value={picked} onChange={setPicked} disabled={busy} />
      </Card>

      <StickyActionBar>
        <Button
          size="lg"
          block
          className="md:w-auto"
          disabled={ids.length === 0 || setSigners.isPending}
          onClick={() => setConfirm(true)}
        >
          <Lock aria-hidden className="size-5" />
          Mulai proses TTD
        </Button>
        <Button
          size="lg"
          variant="secondary"
          block
          className="md:w-auto"
          disabled={ids.length === 0 || start.isPending}
          loading={setSigners.isPending && !confirm}
          onClick={() => void setSigners.mutateAsync({ id: documentId, data: { signer_user_ids: ids } }).catch(() => undefined)}
        >
          Simpan urutan
        </Button>
      </StickyActionBar>

      <ConfirmDialog
        open={confirm}
        tone="primary"
        title="Mulai proses tanda tangan?"
        description={`Dokumen akan terkunci dan dikirim ke ${ids.length} penandatangan secara berurutan. Berkas, judul, dan daftar penandatangan tidak dapat diubah lagi.`}
        confirmLabel="Ya, kunci dan mulai"
        loading={busy}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          try {
            await setSigners.mutateAsync({ id: documentId, data: { signer_user_ids: ids } })
            await start.mutateAsync({ id: documentId })
            setConfirm(false)
            onStarted?.()
          } catch {
            setConfirm(false)
          }
        }}
      />
    </>
  )
}
