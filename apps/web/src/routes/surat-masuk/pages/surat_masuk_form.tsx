import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { FormField } from '@/components/form'
import { AttachmentPicker } from '@/components/surat-masuk/AttachmentPicker'
import { CATEGORY_LABEL } from '@/components/surat-masuk/labels'
import {
  emptyLetterValues,
  letterSchema,
  letterToValues,
  valuesToRequest,
} from '@/components/surat-masuk/letterSchema'
import type { LetterFormValues } from '@/components/surat-masuk/letterSchema'
import type { LetterIn } from '@/components/surat-masuk/types'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { ErrorState } from '@/components/ui/ErrorState'
import { Input } from '@/components/ui/Input'
import { PageHeader } from '@/components/ui/PageHeader'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import {
  useAddLetterInAttachment,
  useCreateLetterIn,
  useLetterIn,
  useUpdateLetterIn,
} from '@/hooks/useLettersIn'

const FORM_ID = 'letter-in-form'

function LetterForm({ letter }: { letter?: LetterIn }) {
  const navigate = useNavigate()
  const create = useCreateLetterIn()
  const update = useUpdateLetterIn()
  const addAttachment = useAddLetterInAttachment()
  const [files, setFiles] = useState<File[]>([])
  const [uploading, setUploading] = useState(false)
  const form = useZodForm(letterSchema, {
    defaultValues: letter ? letterToValues(letter) : emptyLetterValues(),
  })
  const { errors } = form.formState
  const pending = create.isPending || update.isPending || uploading

  const onSubmit = form.handleSubmit(async (v: LetterFormValues) => {
    let id = letter?.id
    try {
      if (letter) await update.mutateAsync({ id: letter.id, data: valuesToRequest(v, true) })
      else id = (await create.mutateAsync({ data: valuesToRequest(v) })).data.id
    } catch (err) {
      applyApiErrors(form, err)
      return
    }
    if (!id) return
    // Surat sudah tersimpan; lampiran diunggah satu per satu, yang gagal tetap bisa ditambah dari halaman detail.
    setUploading(true)
    let failed = 0
    for (const file of files) {
      try {
        await addAttachment.mutateAsync({ id, data: { file } })
      } catch {
        failed++
      }
    }
    setUploading(false)
    if (failed > 0)
      toast.error(`${failed} lampiran gagal diunggah. Tambahkan lagi dari halaman detail surat.`)
    navigate(`/surat/masuk/${id}`, { replace: true })
  })

  return (
    <form id={FORM_ID} onSubmit={onSubmit} noValidate className="max-w-2xl space-y-4">
      <FormField
        label="Nomor surat pengirim"
        hint="Sesuai yang tertera di surat; boleh kosong."
        error={errors.letter_number?.message}
      >
        <Input autoComplete="off" {...form.register('letter_number')} />
      </FormField>
      <FormField label="Pengirim" required error={errors.sender?.message}>
        <Input
          autoComplete="off"
          placeholder="Contoh: Kementerian Agama Kota"
          {...form.register('sender')}
        />
      </FormField>
      <FormField label="Perihal" required error={errors.subject?.message}>
        <Input autoComplete="off" {...form.register('subject')} />
      </FormField>
      <FormField label="Tanggal surat" required error={errors.letter_date?.message}>
        <DateInput {...form.register('letter_date')} />
      </FormField>
      <FormField label="Tanggal diterima" required error={errors.received_date?.message}>
        <DateInput {...form.register('received_date')} />
      </FormField>
      <FormField label="Kategori" required error={errors.category?.message}>
        <Select {...form.register('category')}>
          {Object.entries(CATEGORY_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField
        label="Ringkasan"
        hint="Isi pokok surat dalam beberapa kalimat."
        error={errors.summary?.message}
      >
        <Textarea rows={4} {...form.register('summary')} />
      </FormField>

      <section aria-labelledby="lampiran-judul" className="space-y-2">
        <h2 id="lampiran-judul" className="text-sm font-semibold">
          {letter ? 'Tambah lampiran' : 'Lampiran'}
        </h2>
        <AttachmentPicker
          files={files}
          onChange={setFiles}
          existing={letter?.attachments.length ?? 0}
          disabled={pending}
        />
      </section>

      <StickyActionBar>
        <Button
          type="submit"
          form={FORM_ID}
          size="lg"
          block
          className="md:w-auto"
          loading={pending}
        >
          {letter ? 'Simpan perubahan' : 'Simpan surat'}
        </Button>
      </StickyActionBar>
    </form>
  )
}

/** Halaman tambah (`/surat/masuk/baru`) dan ubah (`/surat/masuk/:id/ubah`). */
export function Component() {
  const { id } = useParams()
  const query = useLetterIn(id)
  const letter = query.data?.data
  const back = id ? `/surat/masuk/${id}` : '/surat/masuk'

  return (
    <>
      <Link
        to={back}
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
      >
        <ArrowLeft aria-hidden className="size-5" />
        {id ? 'Kembali ke surat' : 'Semua surat masuk'}
      </Link>
      <PageHeader title={id ? 'Ubah surat masuk' : 'Catat surat masuk'} />
      {id && query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat surat" className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : id && (query.error || !letter) ? (
        <ErrorState
          title="Surat tidak dapat dimuat"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <LetterForm key={letter?.id ?? 'baru'} letter={letter} />
      )}
    </>
  )
}
