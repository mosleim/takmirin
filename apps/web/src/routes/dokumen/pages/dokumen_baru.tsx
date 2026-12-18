import { ArrowLeft, Archive, CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { DocumentFilePicker, isPdf } from '@/components/dokumen/DocumentFilePicker'
import { CATEGORY_LABEL } from '@/components/dokumen/labels'
import { SignerSetup } from '@/components/dokumen/SignerSetup'
import type { Doc } from '@/components/dokumen/types'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useCreateDocument } from '@/hooks/useDocuments'
import { cn } from '@/lib/cn'

const schema = z.object({
  title: z.string().trim().min(1, 'Judul wajib diisi').max(300, 'Maksimal 300 karakter'),
  category: z.enum(['umum', 'keputusan', 'laporan', 'kontrak', 'lainnya']),
})

function Steps({ step, pdf }: { step: 1 | 2; pdf: boolean }) {
  const items = pdf ? ['Unggah berkas', 'Atur penandatangan'] : ['Unggah berkas']
  return (
    <ol aria-label="Langkah" className="mb-4 flex gap-2">
      {items.map((label, i) => {
        const n = i + 1
        const active = n === step
        return (
          <li
            key={label}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex min-h-(--size-btn) flex-1 items-center gap-2 rounded-md border px-3 text-sm font-semibold',
              active ? 'border-primary bg-primary-soft text-primary' : 'border-border text-muted',
            )}
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-xs tabular">
              {n < step ? <CircleCheck aria-hidden className="size-5 text-primary" /> : n}
            </span>
            {label}
          </li>
        )
      })}
    </ol>
  )
}

export function Component() {
  const navigate = useNavigate()
  const create = useCreateDocument()
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string>()
  const [created, setCreated] = useState<{ doc: Doc; pdf: boolean } | null>(null)
  const form = useZodForm(schema, { defaultValues: { title: '', category: 'umum' } })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit(async (v) => {
    if (!file) return setFileError('Pilih berkas dokumen terlebih dahulu')
    try {
      const res = await create.mutateAsync({ data: { file, title: v.title, category: v.category } })
      setCreated({ doc: res.data, pdf: isPdf(file) })
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  const back = (
    <Link
      to="/dokumen"
      className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
    >
      <ArrowLeft aria-hidden className="size-5" />
      Semua dokumen
    </Link>
  )

  if (created && created.pdf) {
    return (
      <>
        {back}
        <h1 className="mb-1 text-2xl font-bold tracking-tight">Atur penandatangan</h1>
        <p className="mb-4 text-sm text-muted break-words">
          Dokumen &ldquo;{created.doc.title}&rdquo; tersimpan sebagai draf. Pilih siapa yang menandatangani
          dan urutannya.
        </p>
        <Steps step={2} pdf />
        <SignerSetup
          documentId={created.doc.id}
          initial={created.doc.signers.map((s) => ({ userId: s.signer_user_id, name: s.signer_name }))}
          onStarted={() => navigate(`/dokumen/${created.doc.id}`, { replace: true })}
        />
      </>
    )
  }

  if (created) {
    return (
      <>
        {back}
        <Card>
          <EmptyState
            icon={Archive}
            title="Dokumen diarsipkan"
            description="Berkas ini bukan PDF sehingga disimpan sebagai arsip dan tidak dapat memulai proses tanda tangan."
          />
        </Card>
        <StickyActionBar>
          <Button size="lg" block className="md:w-auto" onClick={() => navigate(`/dokumen/${created.doc.id}`)}>
            Lihat dokumen
          </Button>
        </StickyActionBar>
      </>
    )
  }

  return (
    <>
      {back}
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Dokumen baru</h1>
      <Steps step={1} pdf={!file || isPdf(file)} />
      <form id="document-form" onSubmit={onSubmit} noValidate>
        <Card className="space-y-4">
          <FormField label="Berkas dokumen" required>
            {(a11y) => (
              <div {...a11y}>
                <DocumentFilePicker
                  file={file}
                  onChange={(f) => {
                    setFile(f)
                    setFileError(undefined)
                    if (f && !form.getValues('title')) form.setValue('title', f.name.replace(/\.[^.]+$/, ''))
                  }}
                  disabled={create.isPending}
                  error={fileError}
                />
              </div>
            )}
          </FormField>
          <FormField label="Judul dokumen" required error={errors.title?.message}>
            <Input placeholder="Contoh: SK Kepengurusan Takmir 2026" {...form.register('title')} />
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
        </Card>
        <StickyActionBar>
          <Button type="submit" size="lg" block className="md:w-auto" loading={create.isPending}>
            {file && !isPdf(file) ? 'Simpan sebagai arsip' : 'Unggah dan lanjut'}
          </Button>
        </StickyActionBar>
      </form>
    </>
  )
}
