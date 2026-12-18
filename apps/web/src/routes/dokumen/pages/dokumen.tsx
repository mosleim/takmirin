import { FileText, Plus, Lock } from 'lucide-react'
import { useNavigate } from 'react-router'
import { DocumentStatusBadge } from '@/components/dokumen/DocumentBadges'
import { CATEGORY_LABEL, STATUS_LABEL, options, progressLabel } from '@/components/dokumen/labels'
import type { Doc, DocCategory, DocStatus } from '@/components/dokumen/types'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { DataList } from '@/components/ui/DataList'
import type { DataColumn } from '@/components/ui/DataList'
import { EmptyState } from '@/components/ui/EmptyState'
import { FilterChips } from '@/components/ui/FilterChips'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { SearchInput } from '@/components/ui/SearchInput'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Tabs } from '@/components/ui/Tabs'
import { useCan } from '@/hooks/useCan'
import { useDocumentsList } from '@/hooks/useDocuments'
import { useListParams } from '@/hooks/useListParams'
import { formatDate } from '@/lib/format'

const TABS = [
  { value: 'semua', label: 'Semua' },
  { value: 'perlu', label: 'Perlu TTD saya' },
  { value: 'selesai', label: 'Selesai' },
]
const SCOPE = { semua: 'all', perlu: 'awaiting_my_signature', selesai: 'signed' } as const
const STATUS_OPTIONS = options(STATUS_LABEL)
const CATEGORY_OPTIONS = options(CATEGORY_LABEL)

const EMPTY_TEXT = {
  semua: 'Belum ada dokumen',
  perlu: 'Tidak ada dokumen yang menunggu tanda tangan Anda',
  selesai: 'Belum ada dokumen yang selesai ditandatangani',
} as const

function Progress({ doc }: { doc: Doc }) {
  if (doc.signers.length === 0) return <span className="text-muted">Belum ada penandatangan</span>
  return <span className="tabular">{progressLabel(doc.signers)}</span>
}

export function Component() {
  const navigate = useNavigate()
  const canWrite = useCan('documents:write')
  const [params, setParams] = useListParams({ tab: 'semua', status: '', category: '' })
  const tab = (params.tab in SCOPE ? params.tab : 'semua') as keyof typeof SCOPE

  const query = useDocumentsList({
    page: params.page,
    limit: params.limit,
    q: params.q || undefined,
    scope: SCOPE[tab],
    status: (params.status || undefined) as DocStatus | undefined,
    category: (params.category || undefined) as DocCategory | undefined,
    sort: '-created_at',
  })
  const items = query.data?.data ?? []
  const meta = query.data?.meta
  const filtered = !!(params.q || params.status || params.category)

  const columns: DataColumn<Doc>[] = [
    {
      key: 'title',
      header: 'Judul',
      render: (d) => <span className="block max-w-md font-semibold">{d.title}</span>,
    },
    { key: 'cat', header: 'Kategori', render: (d) => CATEGORY_LABEL[d.category] },
    { key: 'prog', header: 'Kemajuan', render: (d) => <Progress doc={d} /> },
    {
      key: 'date',
      header: 'Dibuat',
      render: (d) => formatDate(d.created_at),
      className: 'whitespace-nowrap',
    },
    { key: 'status', header: 'Status', render: (d) => <DocumentStatusBadge status={d.status} /> },
  ]

  return (
    <>
      <PageHeader title="Dokumen" description={meta ? `${meta.total} dokumen` : undefined} />
      <Tabs
        className="mb-4"
        label="Kelompok dokumen"
        items={TABS}
        value={tab}
        onChange={(v) => setParams({ tab: v, status: '' })}
      />

      <div className="mb-4 space-y-2">
        <SearchInput
          value={params.q}
          onChange={(q) => setParams({ q })}
          placeholder="Cari judul dokumen"
          label="Cari dokumen"
        />
        {tab !== 'selesai' && (
          <FilterChips
            label="Filter status"
            options={STATUS_OPTIONS}
            value={params.status}
            onChange={(status) => setParams({ status })}
            allLabel="Semua status"
          />
        )}
        <FilterChips
          label="Filter kategori"
          options={CATEGORY_OPTIONS}
          value={params.category}
          onChange={(category) => setParams({ category })}
          allLabel="Semua kategori"
        />
      </div>

      <DataList
        items={items}
        columns={columns}
        rowKey={(d) => d.id}
        onRowClick={(d) => navigate(`/dokumen/${d.id}`)}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={FileText}
            title={filtered ? 'Dokumen tidak ditemukan' : EMPTY_TEXT[tab]}
            description={
              filtered
                ? 'Ubah kata kunci atau filter pencarian.'
                : tab === 'semua' && canWrite
                  ? 'Unggah dokumen PDF pertama dengan tombol di bawah.'
                  : 'Dokumen yang relevan dengan Anda akan tampil di sini.'
            }
          />
        }
        renderCard={(d) => (
          <Card className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-semibold text-muted">{CATEGORY_LABEL[d.category]}</span>
              <DocumentStatusBadge status={d.status} />
            </div>
            <p className="line-clamp-2 font-semibold break-words">{d.title}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <Progress doc={d} />
              <span>{formatDate(d.created_at)}</span>
              {d.locked_at && (
                <span className="inline-flex items-center gap-1">
                  <Lock aria-hidden className="size-3.5" />
                  Terkunci
                </span>
              )}
            </div>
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
          <Button size="lg" block className="md:w-auto" onClick={() => navigate('/dokumen/baru')}>
            <Plus aria-hidden className="size-5" />
            Unggah dokumen
          </Button>
        </StickyActionBar>
      )}
    </>
  )
}
