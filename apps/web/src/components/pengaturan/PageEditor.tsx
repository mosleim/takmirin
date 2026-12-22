import { ExternalLink, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Controller } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { FormField } from '@/components/form'
import { SafeMarkdown } from '@/components/publik/SafeMarkdown'
import { usePublicPath } from '@/components/publik/usePublicRoute'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Input } from '@/components/ui/Input'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Switch } from '@/components/ui/Switch'
import { Tabs } from '@/components/ui/Tabs'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { usePageMutations } from '@/hooks/usePages'
import { ApiError } from '@/lib/api-mutator'
import { emptyPageValues, pageSchema, pageToValues, slugify } from './pageSchema'
import type { SitePage } from './types'

const FORM_ID = 'site-page-form'
const LIST = '/pengaturan/situs'

/** Editor halaman situs: judul, slug otomatis, Markdown (Tulis/Pratinjau), terbit & tampil di menu. */
export function PageEditor({ page, orgSlug }: { page?: SitePage; orgSlug?: string }) {
  const navigate = useNavigate()
  const { create, update, remove } = usePageMutations()
  const [tab, setTab] = useState<'tulis' | 'pratinjau'>('tulis')
  const [slugTouched, setSlugTouched] = useState(!!page)
  const [delOpen, setDelOpen] = useState(false)
  const path = usePublicPath(orgSlug ?? 'organisasi')
  const form = useZodForm(pageSchema, { defaultValues: page ? pageToValues(page) : emptyPageValues })
  const { errors } = form.formState
  const saving = create.isPending || update.isPending
  const titleReg = form.register('title')
  const slugReg = form.register('slug')
  const content = form.watch('content_md')
  const slug = form.watch('slug')
  const published = form.watch('is_published')

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      if (page) await update.mutateAsync({ id: page.id, data: v })
      else await create.mutateAsync({ data: v })
      navigate(LIST, { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CONFLICT')
        form.setError('slug', { type: 'server', message: 'Alamat halaman ini sudah dipakai halaman lain. Ganti slug.' })
      else applyApiErrors(form, err)
    }
  })

  const onDelete = async () => {
    if (!page) return
    try {
      await remove.mutateAsync({ id: page.id })
      navigate(LIST, { replace: true })
    } catch {
      setDelOpen(false)
    }
  }

  return (
    <>
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="max-w-3xl space-y-4">
        <Card className="space-y-4">
          <FormField label="Judul halaman" required error={errors.title?.message}>
            <Input
              autoComplete="off"
              placeholder="Contoh: Tentang Kami"
              {...titleReg}
              onChange={(e) => {
                void titleReg.onChange(e)
                if (!slugTouched) form.setValue('slug', slugify(e.target.value), { shouldValidate: form.formState.isSubmitted })
              }}
            />
          </FormField>
          <FormField
            label="Alamat halaman (slug)"
            required
            hint={`Tampil sebagai ${path(slug || 'slug-halaman')}`}
            error={errors.slug?.message}
          >
            <Input
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className="font-mono"
              {...slugReg}
              onChange={(e) => {
                setSlugTouched(true)
                void slugReg.onChange(e)
              }}
            />
          </FormField>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Isi halaman</h2>
          <Tabs
            label="Mode isi"
            value={tab}
            onChange={(v) => setTab(v as 'tulis' | 'pratinjau')}
            items={[
              { value: 'tulis', label: 'Tulis' },
              { value: 'pratinjau', label: 'Pratinjau' },
            ]}
          />
          {tab === 'tulis' ? (
            <FormField label="Isi (Markdown)" hint="Dukung judul (##), daftar (-), tebal (**teks**), tautan ([teks](https://...)), dan tabel." error={errors.content_md?.message}>
              <Textarea rows={14} className="min-h-72 leading-relaxed" placeholder="Tulis isi halaman di sini…" {...form.register('content_md')} />
            </FormField>
          ) : (
            <div role="tabpanel" aria-label="Pratinjau isi" className="min-h-72 rounded-md border border-border bg-surface p-4">
              {content.trim() ? (
                <SafeMarkdown source={content} />
              ) : (
                <p className="text-sm text-muted">Belum ada isi untuk dipratinjau.</p>
              )}
            </div>
          )}
        </Card>

        <Card>
          <Controller
            control={form.control}
            name="is_published"
            render={({ field }) => (
              <Switch
                checked={field.value}
                onChange={field.onChange}
                label="Terbitkan"
                hint={field.value ? 'Halaman tampil di situs publik.' : 'Draf: hanya terlihat oleh pengurus.'}
              />
            )}
          />
          <Controller
            control={form.control}
            name="show_in_nav"
            render={({ field }) => (
              <Switch checked={field.value} onChange={field.onChange} label="Tampilkan di menu situs" hint="Hanya berlaku bila halaman diterbitkan." />
            )}
          />
          {page && published && orgSlug && (
            <a
              href={path(page.slug)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-(--size-btn) items-center gap-2 text-base font-semibold text-primary"
            >
              <ExternalLink aria-hidden className="size-5" />
              Lihat di situs publik
            </a>
          )}
        </Card>

        {page && (
          <Button variant="ghost" className="text-danger-text" disabled={saving} onClick={() => setDelOpen(true)}>
            <Trash2 aria-hidden className="size-5" />
            Hapus halaman
          </Button>
        )}

        <StickyActionBar>
          <Button type="submit" size="lg" loading={saving}>
            {page ? 'Simpan halaman' : published ? 'Simpan & terbitkan' : 'Simpan sebagai draf'}
          </Button>
          <Button variant="secondary" size="lg" disabled={saving} onClick={() => navigate(LIST)}>
            Batal
          </Button>
        </StickyActionBar>
      </form>

      <ConfirmDialog
        open={delOpen}
        title="Hapus halaman?"
        description={`Halaman "${page?.title ?? ''}" akan dihapus dan tidak lagi tampil di situs publik. Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, hapus"
        loading={remove.isPending}
        onConfirm={() => void onDelete()}
        onCancel={() => setDelOpen(false)}
      />
    </>
  )
}
