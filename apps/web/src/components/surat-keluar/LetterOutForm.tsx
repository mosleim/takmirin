import { FileText, Eye, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Controller } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { FormField } from '@/components/form'
import { SignerPicker } from '@/components/dokumen/SignerPicker'
import type { PickedSigner } from '@/components/dokumen/SignerPicker'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DateInput } from '@/components/ui/DateInput'
import { Input } from '@/components/ui/Input'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import {
  useCreateLetterOut,
  useDeleteLetterOut,
  useLetterOutPdf,
  useSubmitLetterOut,
  useUpdateLetterOut,
} from '@/hooks/useLettersOut'
import { useLetterTemplate } from '@/hooks/useLetterTemplates'
import { useSignerCandidates } from '@/hooks/useSignature'
import { htmlToText } from './labels'
import { emptyLetterValues, letterOutSchema, letterToValues, submitProblems } from './letterSchema'
import type { LetterOutFormValues } from './letterSchema'
import { openPdfWindow, pdfFilename } from './pdf'
import { RichTextEditor } from './RichTextEditor'
import { TemplatePickerSheet } from './TemplatePickerSheet'
import type { LetterOut, LetterTemplate } from './types'

const FORM_ID = 'letter-out-form'

/**
 * Form draf surat keluar (baru / ubah): templat, penerima, perihal, tanggal, kode, penandatangan berurut,
 * isi (RichTextEditor). Aksi di bilah bawah: Simpan draf, Ajukan review. Pratinjau PDF menyimpan dulu bila perlu.
 */
export function LetterOutForm({ letter }: { letter?: LetterOut }) {
  const navigate = useNavigate()
  const create = useCreateLetterOut()
  const update = useUpdateLetterOut()
  const del = useDeleteLetterOut()
  const submit = useSubmitLetterOut()
  const { fetchPdf, pending: pdfPending } = useLetterOutPdf()
  const candidates = useSignerCandidates({ limit: 100 })

  const [templateId, setTemplateId] = useState<string | null>(letter?.template_id ?? null)
  const [templateName, setTemplateName] = useState<string | null>(null)
  const savedTemplate = useLetterTemplate(templateName ? undefined : (templateId ?? undefined))
  const [pickerOpen, setPickerOpen] = useState(false)
  const [replacing, setReplacing] = useState<LetterTemplate | null>(null)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const [names, setNames] = useState<Record<string, string>>({})

  const form = useZodForm(letterOutSchema, {
    defaultValues: letter ? letterToValues(letter) : emptyLetterValues(),
  })
  const { errors, isDirty } = form.formState
  const dirty = isDirty || !letter || templateId !== (letter.template_id ?? null)
  const saving = create.isPending || update.isPending
  const busy = saving || submit.isPending || del.isPending || pdfPending !== null

  const nameOf = new Map((candidates.data?.data ?? []).map((c) => [c.user_id, c.full_name]))
  const signerIds = form.watch('signer_ids')
  const picked: PickedSigner[] = signerIds.map((id) => ({
    userId: id,
    name: names[id] ?? nameOf.get(id) ?? 'Penandatangan',
  }))
  const setPicked = (next: PickedSigner[]) => {
    setNames((p) => ({ ...p, ...Object.fromEntries(next.map((n) => [n.userId, n.name])) }))
    form.setValue(
      'signer_ids',
      next.map((n) => n.userId),
      { shouldDirty: true, shouldValidate: true },
    )
  }

  const applyTemplate = (t: LetterTemplate) => {
    setTemplateId(t.id)
    setTemplateName(t.name)
    form.setValue('code', t.code, { shouldDirty: true, shouldValidate: true })
    if (!form.getValues('subject').trim() && t.subject_default)
      form.setValue('subject', t.subject_default, { shouldDirty: true, shouldValidate: true })
    form.setValue('body_html', t.body_html, { shouldDirty: true, shouldValidate: true })
  }
  const pickTemplate = (t: LetterTemplate) => {
    setPickerOpen(false)
    if (htmlToText(form.getValues('body_html')) !== '') setReplacing(t)
    else applyTemplate(t)
  }

  /** Simpan ke server (buat/ubah). Mengembalikan id surat, atau null bila gagal. */
  const persist = async (v: LetterOutFormValues): Promise<string | null> => {
    const data = { ...v, template_id: templateId }
    try {
      if (letter) {
        if (dirty) await update.mutateAsync({ id: letter.id, data })
        return letter.id
      }
      return (await create.mutateAsync({ data })).data.id
    } catch (err) {
      applyApiErrors(form, err)
      return null
    }
  }

  const onSave = form.handleSubmit(async (v) => {
    const id = await persist(v)
    if (id && !letter) navigate(`/surat/keluar/${id}`, { replace: true })
    else if (id) form.reset(v)
  })

  // bukan form.formState.errors: nilainya masih lama sesaat setelah `await form.trigger()`
  const firstInvalid = () =>
    letterOutSchema.keyof().options.find((name) => form.getFieldState(name).invalid)

  /** Fokus ke isian yang salah; editor isi surat bukan input, jadi difokus lewat DOM. */
  const focusField = (name: string | undefined) => {
    if (name === 'body_html') document.querySelector<HTMLElement>('.rte-content')?.focus()
    else if (name) form.setFocus(name as keyof LetterOutFormValues)
  }

  const onPreview = async () => {
    // jendela dibuka saat klik (anti pop-up diblokir); diisi setelah PDF siap
    const show = openPdfWindow(pdfFilename(null, letter?.id ?? 'pratinjau'))
    if (!(await form.trigger())) {
      show(null)
      // galat isian bisa berada di luar layar, di atas tombol
      toast.error('Lengkapi isian yang ditandai sebelum pratinjau.')
      focusField(firstInvalid())
      return
    }
    const id = await persist(form.getValues())
    if (!id) return show(null)
    show(await fetchPdf(id, 'preview'))
    if (!letter) navigate(`/surat/keluar/${id}`, { replace: true })
    else form.reset(form.getValues())
  }

  const onAskSubmit = async () => {
    const ok = await form.trigger()
    const problems = submitProblems(form.getValues())
    for (const p of problems) form.setError(p.field, { type: 'manual', message: p.message })
    if (!ok || problems.length > 0) {
      focusField(problems[0]?.field ?? firstInvalid())
      return
    }
    setSubmitOpen(true)
  }

  const onConfirmSubmit = async () => {
    const id = await persist(form.getValues())
    if (!id) return setSubmitOpen(false)
    try {
      await submit.mutateAsync({ id })
      navigate(`/surat/keluar/${id}`, { replace: true })
    } catch {
      setSubmitOpen(false)
      // surat sudah tersimpan; galat ajuan ditampilkan lewat toast hook
      if (!letter) navigate(`/surat/keluar/${id}`, { replace: true })
    }
  }

  return (
    <>
      {letter?.review_note && (
        <p
          role="status"
          className="mb-4 flex gap-2 rounded-md bg-warning-soft p-3 text-sm break-words text-warning-text"
        >
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            <span className="font-semibold">Dikembalikan oleh reviewer.</span> {letter.review_note}
          </span>
        </p>
      )}

      <form id={FORM_ID} onSubmit={onSave} noValidate className="max-w-2xl space-y-4">
        <Card className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
            <FileText aria-hidden className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-muted">Templat</span>
            <span className="block truncate font-semibold">
              {templateName ??
                (templateId
                  ? (savedTemplate.data?.data.name ?? 'Templat terpilih')
                  : 'Tanpa templat')}
            </span>
          </span>
          <Button variant="secondary" disabled={busy} onClick={() => setPickerOpen(true)}>
            {templateId ? 'Ganti' : 'Pilih templat'}
          </Button>
        </Card>

        <FormField label="Penerima" required error={errors.recipient?.message}>
          <Input
            autoComplete="off"
            placeholder="Contoh: Kepala KUA Kecamatan Sukamaju"
            {...form.register('recipient')}
          />
        </FormField>
        <FormField label="Perihal" required error={errors.subject?.message}>
          <Input autoComplete="off" {...form.register('subject')} />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Tanggal surat" required error={errors.letter_date?.message}>
            <DateInput {...form.register('letter_date')} />
          </FormField>
          <FormField
            label="Kode surat"
            required
            hint="1-6 huruf untuk nomor surat, mis. UM."
            error={errors.code?.message}
          >
            <Input
              autoComplete="off"
              maxLength={6}
              className="uppercase"
              {...form.register('code')}
            />
          </FormField>
        </div>

        <section aria-labelledby="ttd-judul" className="space-y-2">
          <h2 id="ttd-judul" className="text-sm font-semibold">
            Penandatangan
          </h2>
          <Card>
            <SignerPicker value={picked} onChange={setPicked} disabled={busy} />
          </Card>
          {errors.signer_ids?.message && (
            <p role="alert" className="text-sm font-medium text-danger-text">
              {errors.signer_ids.message}
            </p>
          )}
        </section>

        <FormField label="Isi surat" required error={errors.body_html?.message}>
          {(a11y) => (
            <Controller
              control={form.control}
              name="body_html"
              render={({ field }) => (
                <RichTextEditor
                  value={field.value}
                  onChange={field.onChange}
                  disabled={busy}
                  invalid={!!errors.body_html}
                  describedBy={a11y['aria-describedby']}
                />
              )}
            />
          )}
        </FormField>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="secondary"
            loading={pdfPending === 'preview'}
            disabled={busy && pdfPending === null}
            onClick={() => void onPreview()}
          >
            <Eye aria-hidden className="size-5" />
            Pratinjau PDF
          </Button>
          {letter && (
            <Button
              variant="ghost"
              className="text-danger-text"
              disabled={busy}
              onClick={() => setDelOpen(true)}
            >
              <Trash2 aria-hidden className="size-5" />
              Hapus draf
            </Button>
          )}
        </div>
        <p className="text-sm text-muted">
          Pratinjau memakai tanda air dan belum bernomor. Nomor surat diberikan saat surat
          disetujui.
        </p>

        <StickyActionBar>
          <div className="flex gap-2 md:flex-row-reverse">
            <Button
              size="lg"
              className="min-w-0 flex-1 md:flex-none"
              disabled={busy && !submit.isPending}
              loading={submit.isPending}
              onClick={() => void onAskSubmit()}
            >
              Ajukan review
            </Button>
            <Button
              type="submit"
              form={FORM_ID}
              variant="secondary"
              size="lg"
              className="min-w-0 flex-1 md:flex-none"
              loading={saving}
              disabled={busy && !saving}
            >
              Simpan draf
            </Button>
          </div>
        </StickyActionBar>
      </form>

      <TemplatePickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={pickTemplate}
      />
      <ConfirmDialog
        open={!!replacing}
        tone="primary"
        title="Ganti isi dengan templat?"
        description={`Isi surat saat ini akan diganti dengan isi templat "${replacing?.name ?? ''}". Penerima dan penandatangan tidak berubah.`}
        confirmLabel="Ya, ganti isi"
        onCancel={() => setReplacing(null)}
        onConfirm={() => {
          if (replacing) applyTemplate(replacing)
          setReplacing(null)
        }}
      />
      <ConfirmDialog
        open={submitOpen}
        tone="primary"
        title="Ajukan surat untuk review?"
        description="Setelah diajukan, isi surat dibekukan dan tidak dapat diubah kecuali dikembalikan oleh reviewer. Nomor surat diberikan saat disetujui."
        confirmLabel="Ya, ajukan"
        loading={saving || submit.isPending}
        onCancel={() => !(saving || submit.isPending) && setSubmitOpen(false)}
        onConfirm={() => void onConfirmSubmit()}
      />
      <ConfirmDialog
        open={delOpen}
        title="Hapus draf surat?"
        description="Draf ini dihapus dan tidak dapat dikembalikan."
        confirmLabel="Ya, hapus"
        loading={del.isPending}
        onCancel={() => setDelOpen(false)}
        onConfirm={async () => {
          if (!letter) return
          try {
            await del.mutateAsync({ id: letter.id })
            setDelOpen(false)
            navigate('/surat/keluar', { replace: true })
          } catch {
            setDelOpen(false)
          }
        }}
      />
    </>
  )
}
