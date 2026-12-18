import { PenLine } from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useDeclineDocument, useMySignature, useSignDocument } from '@/hooks/useSignature'

/** Sheet konfirmasi "Tanda tangani": menampilkan gambar tanda tangan yang akan dipakai. */
export function SignSheet({
  open,
  onClose,
  documentId,
  title,
}: {
  open: boolean
  onClose: () => void
  documentId: string
  title: string
}) {
  const sig = useMySignature(open)
  const sign = useSignDocument()
  const info = sig.data?.data
  const ready = !!info?.has_signature

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Tanda tangani dokumen"
      description={`"${title}" akan ditandatangani atas nama Anda. Tindakan ini tidak dapat dibatalkan.`}
      footer={
        <>
          <Button
            size="lg"
            disabled={!ready}
            loading={sign.isPending}
            onClick={async () => {
              try {
                await sign.mutateAsync({ id: documentId })
                onClose()
              } catch {
                /* toast ditangani hook */
              }
            }}
          >
            <PenLine aria-hidden className="size-5" />
            Tanda tangani sekarang
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={sign.isPending}>
            Batal
          </Button>
        </>
      }
    >
      <div className="pb-2">
        {sig.isLoading ? (
          <Skeleton className="h-28 w-full" />
        ) : ready && info?.url ? (
          <figure className="rounded-md border border-border bg-white p-3">
            <img src={info.url} alt="Tanda tangan Anda" className="mx-auto max-h-32 object-contain" />
            <figcaption className="mt-2 text-center text-xs text-neutral-600">
              Tanda tangan yang akan dipakai
            </figcaption>
          </figure>
        ) : (
          <div role="alert" className="rounded-md bg-warning-soft p-3 text-sm text-warning-text">
            <p className="font-semibold">Anda belum memiliki tanda tangan.</p>
            <p className="mt-1">
              Buat tanda tangan di halaman profil terlebih dahulu, lalu kembali ke dokumen ini.
            </p>
            <Link
              to="/profil"
              className="mt-2 inline-flex min-h-(--size-btn) items-center font-semibold underline"
            >
              Buka profil
            </Link>
          </div>
        )}
      </div>
    </BottomSheet>
  )
}

const FORM_ID = 'decline-form'
const declineSchema = z.object({
  reason: z.string().trim().min(1, 'Alasan wajib diisi').max(1000, 'Maksimal 1000 karakter'),
})

/** Sheet "Tolak dokumen" dengan alasan wajib. Dokumen tetap terkunci setelah ditolak. */
export function DeclineSheet({
  open,
  onClose,
  documentId,
}: {
  open: boolean
  onClose: () => void
  documentId: string
}) {
  const decline = useDeclineDocument()
  const form = useZodForm(declineSchema, { defaultValues: { reason: '' } })
  const { errors } = form.formState
  useEffect(() => {
    if (open) form.reset({ reason: '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await decline.mutateAsync({ id: documentId, data: { reason: v.reason } })
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Tolak dokumen"
      description="Proses tanda tangan dihentikan dan pembuat dokumen akan diberi tahu. Dokumen tetap terkunci."
      footer={
        <>
          <Button type="submit" form={FORM_ID} variant="danger" size="lg" loading={decline.isPending}>
            Tolak dokumen
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={decline.isPending}>
            Batal
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="pb-2">
        <FormField label="Alasan penolakan" required error={errors.reason?.message}>
          <Textarea rows={4} placeholder="Contoh: Isi pasal 3 perlu direvisi." {...form.register('reason')} />
        </FormField>
      </form>
    </BottomSheet>
  )
}
