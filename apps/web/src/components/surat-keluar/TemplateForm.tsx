import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Controller } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { FormField } from '@/components/form'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Input } from '@/components/ui/Input'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Switch } from '@/components/ui/Switch'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import {
  useCreateLetterTemplate,
  useDeleteLetterTemplate,
  useUpdateLetterTemplate,
} from '@/hooks/useLetterTemplates'
import { FieldDefList, NEW_FIELD_INPUT_ID } from './FieldDefList'
import { fieldPlaceholders } from './labels'
import { emptyTemplateValues, templateSchema, templateToValues } from './letterSchema'
import { RichTextEditor } from './RichTextEditor'
import type { LetterTemplate } from './types'

const FORM_ID = 'letter-template-form'

/** Form templat surat (baru / ubah) dengan editor isi yang sama seperti surat. */
export function TemplateForm({ template }: { template?: LetterTemplate }) {
  const navigate = useNavigate()
  const create = useCreateLetterTemplate()
  const update = useUpdateLetterTemplate()
  const del = useDeleteLetterTemplate()
  const [delOpen, setDelOpen] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const form = useZodForm(templateSchema, {
    defaultValues: template ? templateToValues(template) : emptyTemplateValues(),
  })
  const { errors } = form.formState
  const saving = create.isPending || update.isPending
  const fields = form.watch('fields')

  const onSubmit = form.handleSubmit(async (v) => {
    // isian yang sudah diketik tetapi belum ditambahkan akan hilang diam-diam
    if (newLabel.trim()) {
      toast.error('Tekan "Tambah isian" dulu, atau kosongkan label isian baru.')
      document.getElementById(NEW_FIELD_INPUT_ID)?.focus()
      return
    }
    try {
      if (template) await update.mutateAsync({ id: template.id, data: v })
      else await create.mutateAsync({ data: v })
      navigate('/surat/keluar/template', { replace: true })
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <>
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="max-w-2xl space-y-4">
        <FormField label="Nama templat" required error={errors.name?.message}>
          <Input
            autoComplete="off"
            placeholder="Contoh: Surat undangan rapat"
            {...form.register('name')}
          />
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
        <FormField
          label="Perihal bawaan"
          hint="Boleh kosong; mengisi perihal saat templat dipakai."
          error={errors.subject_default?.message}
        >
          <Input autoComplete="off" {...form.register('subject_default')} />
        </FormField>
        <Controller
          control={form.control}
          name="is_active"
          render={({ field }) => (
            <Switch
              checked={field.value}
              onChange={field.onChange}
              label="Templat aktif"
              hint="Hanya templat aktif yang muncul saat menulis surat."
            />
          )}
        />
        <FieldDefList
          form={form}
          newLabel={newLabel}
          onNewLabelChange={setNewLabel}
          disabled={saving}
        />
        <FormField label="Isi templat" error={errors.body_html?.message}>
          {(a11y) => (
            <Controller
              control={form.control}
              name="body_html"
              render={({ field }) => (
                <RichTextEditor
                  label="Isi templat"
                  value={field.value}
                  onChange={field.onChange}
                  disabled={saving}
                  invalid={!!errors.body_html}
                  describedBy={a11y['aria-describedby']}
                  extraPlaceholders={fieldPlaceholders(fields)}
                />
              )}
            />
          )}
        </FormField>

        {template && (
          <Button
            variant="ghost"
            className="text-danger-text"
            disabled={saving}
            onClick={() => setDelOpen(true)}
          >
            <Trash2 aria-hidden className="size-5" />
            Hapus templat
          </Button>
        )}

        <StickyActionBar>
          <Button
            type="submit"
            form={FORM_ID}
            size="lg"
            block
            className="md:w-auto"
            loading={saving}
          >
            {template ? 'Simpan perubahan' : 'Simpan templat'}
          </Button>
        </StickyActionBar>
      </form>

      <ConfirmDialog
        open={delOpen}
        title="Hapus templat?"
        description={`Templat "${template?.name ?? ''}" dihapus. Surat yang sudah dibuat dari templat ini tidak terpengaruh.`}
        confirmLabel="Ya, hapus"
        loading={del.isPending}
        onCancel={() => setDelOpen(false)}
        onConfirm={async () => {
          if (!template) return
          try {
            await del.mutateAsync({ id: template.id })
            setDelOpen(false)
            navigate('/surat/keluar/template', { replace: true })
          } catch {
            setDelOpen(false)
          }
        }}
      />
    </>
  )
}
