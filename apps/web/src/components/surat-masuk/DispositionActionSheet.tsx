import { useEffect, useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { Textarea } from '@/components/ui/Textarea'
import { FormField } from '@/components/form'
import { useUpdateDispositionStatus } from '@/hooks/useDispositions'
import type { Disposition } from './types'

export interface DispositionActionSheetProps {
  open: boolean
  onClose: () => void
  disposition: Disposition
}

/** Penerima menandai disposisi: pending -> dibaca -> selesai, dengan catatan opsional. */
export function DispositionActionSheet({
  open,
  onClose,
  disposition,
}: DispositionActionSheetProps) {
  const update = useUpdateDispositionStatus()
  const [note, setNote] = useState('')
  const next = disposition.status === 'pending' ? 'dibaca' : 'selesai'
  const label = next === 'dibaca' ? 'Tandai dibaca' : 'Tandai selesai'

  useEffect(() => {
    if (open) setNote(disposition.note ?? '')
  }, [open, disposition.id, disposition.note])

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={label}
      description={`Instruksi dari ${disposition.from_user_name}: ${disposition.instruction}`}
      footer={
        <>
          <Button
            size="lg"
            loading={update.isPending}
            onClick={async () => {
              try {
                await update.mutateAsync({
                  id: disposition.id,
                  data: { status: next, ...(note.trim() ? { note: note.trim() } : {}) },
                })
                onClose()
              } catch {
                /* toast galat ditampilkan hook */
              }
            }}
          >
            {label}
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={update.isPending}>
            Batal
          </Button>
        </>
      }
    >
      <div className="pb-2">
        <FormField label="Catatan" hint="Opsional, terlihat oleh pemberi disposisi.">
          <Textarea
            rows={3}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </FormField>
      </div>
    </BottomSheet>
  )
}
