import { FileText, Plus, Send } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { LetterOutStatusBadge } from '@/components/surat-keluar/LetterOutBadges'
import { STATUS_LABEL } from '@/components/surat-keluar/labels'
import type { LetterOut, LetterOutStatus } from '@/components/surat-keluar/types'
import { SuratTabs } from '@/components/surat/SuratTabs'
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
import { useCan } from '@/hooks/useCan'
import { useLettersOutList } from '@/hooks/useLettersOut'
import { useListParams } from '@/hooks/useListParams'
import { formatDate } from '@/lib/format'

const STATUS_OPTIONS = (Object.keys(STATUS_LABEL) as LetterOutStatus[]).map((value) => ({
  value,
  label: STATUS_LABEL[value],
}))

const number = (l: LetterOut) => l.number_text ?? '—'

/** `/surat/keluar`: tab Keluar, daftar surat dengan filter status. */
export function Component() {
  const navigate = useNavigate()
  const canWrite = useCan('letters_out:write')
  const [params, setParams] = useListParams({ status: '' })

  const query = useLettersOutList({
    page: params.page,
    limit: params.limit,
    q: params.q || undefined,
    status: (params.status || undefined) as LetterOutStatus | undefined,
    sort: '-letter_date',
  })
  const items = query.data?.data ?? []
  const meta = query.data?.meta
  const filtered = !!(params.q || params.status)

  const columns: DataColumn<LetterOut>[] = [
    { key: 'no', header: 'Nomor', render: number, className: 'tabular whitespace-nowrap' },
    {
      key: 'subject',
      header: 'Perihal',
      render: (l) => (
        <span className="block max-w-md">
          <span className="block font-semibold">{l.subject}</span>
          <span className="block text-muted">Kepada {l.recipient}</span>
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Tanggal',
      render: (l) => formatDate(l.letter_date),
      className: 'whitespace-nowrap',
    },
    { key: 'status', header: 'Status', render: (l) => <LetterOutStatusBadge status={l.status} /> },
  ]

  return (
    <>
      <PageHeader
        title="Surat Keluar"
        description={meta ? `${meta.total} surat` : undefined}
        actions={
          <Link
            to="/surat/keluar/template"
            className="inline-flex min-h-(--size-btn) items-center gap-2 rounded-md border border-border bg-surface px-4 text-base font-semibold hover:bg-primary-soft"
          >
            <FileText aria-hidden className="size-5" />
            Templat
          </Link>
        }
      />
      <SuratTabs active="keluar" className="mb-4" />

      <div className="mb-4 space-y-2">
        <SearchInput
          value={params.q}
          onChange={(q) => setParams({ q })}
          placeholder="Cari perihal atau penerima"
          label="Cari surat keluar"
        />
        <FilterChips
          label="Filter status"
          options={STATUS_OPTIONS}
          value={params.status}
          onChange={(status) => setParams({ status })}
          allLabel="Semua status"
        />
      </div>

      <DataList
        items={items}
        columns={columns}
        rowKey={(l) => l.id}
        onRowClick={(l) => navigate(`/surat/keluar/${l.id}`)}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={Send}
            title={filtered ? 'Surat tidak ditemukan' : 'Belum ada surat keluar'}
            description={
              filtered
                ? 'Ubah kata kunci atau filter pencarian.'
                : canWrite
                  ? 'Tulis surat pertama dari templat dengan tombol di bawah.'
                  : 'Surat keluar yang ditulis sekretariat akan tampil di sini.'
            }
          />
        }
        renderCard={(l) => (
          <Card className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-semibold text-muted tabular">
                {l.number_text ?? 'Belum bernomor'}
              </span>
              <LetterOutStatusBadge status={l.status} />
            </div>
            <p className="line-clamp-2 font-semibold break-words">{l.subject}</p>
            <p className="truncate text-sm text-muted">Kepada {l.recipient}</p>
            <p className="text-xs text-muted">{formatDate(l.letter_date)}</p>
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
            onClick={() => navigate('/surat/keluar/baru')}
          >
            <Plus aria-hidden className="size-5" />
            Buat surat
          </Button>
        </StickyActionBar>
      )}
    </>
  )
}
