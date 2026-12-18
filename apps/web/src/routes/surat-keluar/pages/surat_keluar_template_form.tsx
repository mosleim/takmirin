import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { TemplateForm } from '@/components/surat-keluar/TemplateForm'
import { ErrorState } from '@/components/ui/ErrorState'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { useLetterTemplate } from '@/hooks/useLetterTemplates'

/** `/surat/keluar/template/baru` dan `/surat/keluar/template/:id`. */
export function Component() {
  const { id } = useParams()
  const query = useLetterTemplate(id)
  const template = query.data?.data
  return (
    <>
      <Link
        to="/surat/keluar/template"
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
      >
        <ArrowLeft aria-hidden className="size-5" />
        Semua templat
      </Link>
      <PageHeader title={id ? 'Ubah templat' : 'Buat templat'} />
      {id && query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat templat" className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : id && (query.error || !template) ? (
        <ErrorState
          title="Templat tidak dapat dimuat"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <TemplateForm key={template?.id ?? 'baru'} template={template} />
      )}
    </>
  )
}
