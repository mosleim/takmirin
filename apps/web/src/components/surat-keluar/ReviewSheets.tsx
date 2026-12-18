import { useEffect } from 'react'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useRejectLetterOut, useVoidLetterOut } from '@/hooks/useLettersOut'

const REJECT_FORM = 'reject-letter-form'
const VOID_FORM = 'void-letter-form'

const text = z.string().trim().min(1, 'Wajib diisi').max(1000, 'Maksimal 1000 karakter')
const rejectSchema = z.object({ note: text })
const voidSchema = z.object({ reason: text })

interface SheetProps {
  open: boolean
  onClose: () => void
  letterId: string
}

/** Sheet "Tolak": catatan wajib untuk pembuat; surat kembali ke draf. */
export function RejectSheet({ open, onClose, letterId }: SheetProps) {
  const reject = useRejectLetterOut()
  const form = useZodForm(rejectSchema, { defaultValues: { note: '' } })
  useEffect(() => {
    if (open) form.reset({ note: '' })
  }, [open, form])
  const submit = form.handleSubmit(async ({ note }) => {
    try {
      await reject.mutateAsync({ id: letterId, data: { note } })
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })
  return (
    <BottomSheet
      open={open}
      onClose={() => !reject.isPending && onClose()}
      title="Tolak dan kembalikan ke draf"
      description="Catatan Anda dikirim ke pembuat surat agar dapat diperbaiki."
      footer={
        <>
          <Button
            type="submit"
            form={REJECT_FORM}
            size="lg"
            variant="danger"
            loading={reject.isPending}
          >
            Tolak surat
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={reject.isPending}>
            Batal
          </Button>
        </>
      }
    >
      <form id={REJECT_FORM} onSubmit={submit} noValidate className="pb-2">
        <FormField label="Catatan penolakan" required error={form.formState.errors.note?.message}>
          <Textarea
            rows={4}
            placeholder="Jelaskan bagian yang perlu diperbaiki"
            {...form.register('note')}
          />
        </FormField>
      </form>
    </BottomSheet>
  )
}

/** Sheet "Batalkan (void)": alasan wajib; nomor surat tetap tercatat dan tidak dipakai ulang. */
export function VoidSheet({ open, onClose, letterId }: SheetProps) {
  const voidLetter = useVoidLetterOut()
  const form = useZodForm(voidSchema, { defaultValues: { reason: '' } })
  useEffect(() => {
    if (open) form.reset({ reason: '' })
  }, [open, form])
  const submit = form.handleSubmit(async ({ reason }) => {
    try {
      await voidLetter.mutateAsync({ id: letterId, data: { reason } })
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })
  return (
    <BottomSheet
      open={open}
      onClose={() => !voidLetter.isPending && onClose()}
      title="Batalkan surat?"
      description="Proses tanda tangan dihentikan dan dokumen terkait dibatalkan. Nomor surat tetap tercatat dan tidak dipakai ulang. Tindakan ini tidak dapat diurungkan."
      footer={
        <>
          <Button
            type="submit"
            form={VOID_FORM}
            size="lg"
            variant="danger"
            loading={voidLetter.isPending}
          >
            Ya, batalkan surat
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={voidLetter.isPending}>
            Kembali
          </Button>
        </>
      }
    >
      <form id={VOID_FORM} onSubmit={submit} noValidate className="pb-2">
        <FormField label="Alasan pembatalan" required error={form.formState.errors.reason?.message}>
          <Textarea
            rows={4}
            placeholder="Mis. isi surat keliru setelah disetujui"
            {...form.register('reason')}
          />
        </FormField>
      </form>
    </BottomSheet>
  )
}
