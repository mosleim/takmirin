import { ArrowLeft, FileText, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { DataList } from '@/components/ui/DataList'
import type { DataColumn } from '@/components/ui/DataList'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { SearchInput } from '@/components/ui/SearchInput'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import type { LetterTemplate } from '@/components/surat-keluar/types'
import { useCan } from '@/hooks/useCan'
import { useLetterTemplates } from '@/hooks/useLetterTemplates'
import { useListParams } from '@/hooks/useListParams'

/** `/surat/keluar/template`: daftar templat surat; ubah/buat bagi pemilik izin tulis. */
export function Component() {
  const navigate = useNavigate()
  const canWrite = useCan('letters_out:write')
  const [params, setParams] = useListParams({})
  const query = useLetterTemplates({
    page: params.page,
    limit: params.limit,
    q: params.q || undefined,
    sort: 'name',
  })
  const items = query.data?.data ?? []
  const meta = query.data?.meta
  const open = (t: LetterTemplate) => canWrite && navigate(`/surat/keluar/template/${t.id}`)
  const status = (t: LetterTemplate) => (
    <Badge tone={t.is_active ? 'success' : 'neutral'}>{t.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
  )

  const columns: DataColumn<LetterTemplate>[] = [
    { key: 'name', header: 'Nama', render: (t) => <span className="font-semibold">{t.name}</span> },
    { key: 'code', header: 'Kode', render: (t) => t.code },
    { key: 'subject', header: 'Perihal bawaan', render: (t) => t.subject_default ?? '—' },
    { key: 'active', header: 'Status', render: status },
  ]

  return (
    <>
      <Link
        to="/surat/keluar"
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
      >
        <ArrowLeft aria-hidden className="size-5" />
        Semua surat keluar
      </Link>
      <PageHeader title="Templat surat" description={meta ? `${meta.total} templat` : undefined} />
      <div className="mb-4">
        <SearchInput
          value={params.q}
          onChange={(q) => setParams({ q })}
          placeholder="Cari nama templat"
          label="Cari templat"
        />
      </div>
      <DataList
        items={items}
        columns={columns}
        rowKey={(t) => t.id}
        onRowClick={canWrite ? open : undefined}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={FileText}
            title={params.q ? 'Templat tidak ditemukan' : 'Belum ada templat'}
            description={
              params.q
                ? 'Ubah kata kunci pencarian.'
                : canWrite
                  ? 'Buat templat agar surat yang sering dipakai tidak ditulis ulang.'
                  : 'Templat surat dibuat oleh sekretariat.'
            }
          />
        }
        renderCard={(t) => (
          <Card className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold break-words">{t.name}</p>
              {status(t)}
            </div>
            <p className="text-sm text-muted">
              Kode {t.code}
              {t.subject_default ? ` · ${t.subject_default}` : ''}
            </p>
            {canWrite && (
              <Link
                to={`/surat/keluar/template/${t.id}`}
                className="inline-flex min-h-(--size-btn) items-center text-sm font-semibold text-primary"
              >
                Ubah templat
              </Link>
            )}
          </Card>
        )}
      />
      {meta && (
        <Pagination
          page={meta.page}
          limit={meta.limit}
          total={meta.total}
          onPageChange={(page) => setParams({ page })}
        />
      )}
      {canWrite && (
        <StickyActionBar>
          <Button
            size="lg"
            block
            className="md:w-auto"
            onClick={() => navigate('/surat/keluar/template/baru')}
          >
            <Plus aria-hidden className="size-5" />
            Buat templat
          </Button>
        </StickyActionBar>
      )}
    </>
  )
}
