import { CalendarRange, Inbox, MailOpen, Paperclip, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { DateRangeSheet } from '@/components/surat-masuk/DateRangeSheet'
import {
  LetterStatusBadge,
  PriorityBadge,
  DispositionStatusBadge,
} from '@/components/surat-masuk/LetterBadges'
import {
  CATEGORY_LABEL,
  DISPOSITION_STATUS_LABEL,
  STATUS_LABEL,
  options,
} from '@/components/surat-masuk/labels'
import type {
  Disposition,
  DispositionStatus,
  LetterCategory,
  LetterIn,
  LetterInStatus,
} from '@/components/surat-masuk/types'
import { SuratTabs } from '@/components/surat/SuratTabs'
import { Badge } from '@/components/ui/Badge'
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
import { useMyDispositions } from '@/hooks/useDispositions'
import { useLettersInList } from '@/hooks/useLettersIn'
import { useListParams } from '@/hooks/useListParams'
import { formatDate } from '@/lib/format'

const STATUS_OPTIONS = options(STATUS_LABEL)
const CATEGORY_OPTIONS = options(CATEGORY_LABEL)
const DISPOSITION_OPTIONS = options(DISPOSITION_STATUS_LABEL)

/** Kartu ringkas "Disposisi untuk saya" dengan jumlah yang masih menunggu. */
function MyDispositionsCard() {
  const q = useMyDispositions({ status: 'pending', limit: 1 })
  const pending = q.data?.meta.total ?? 0
  return (
    <Link
      to="?tab=disposisi"
      className="mb-4 flex min-h-(--size-btn-lg) items-center gap-3 rounded-lg border border-border bg-surface p-3 shadow-sm hover:bg-primary-soft"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
        <MailOpen aria-hidden className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Disposisi untuk saya</span>
        <span className="block text-sm text-muted">
          {q.isLoading
            ? 'Memuat...'
            : pending > 0
              ? `${pending} menunggu tindakan Anda`
              : 'Tidak ada yang menunggu'}
        </span>
      </span>
      {pending > 0 && <Badge tone="warning">{pending}</Badge>}
    </Link>
  )
}

function LettersView() {
  const navigate = useNavigate()
  const canWrite = useCan('letters_in:write')
  const [params, setParams] = useListParams({ status: '', category: '', from: '', to: '' })
  const [rangeOpen, setRangeOpen] = useState(false)

  const query = useLettersInList({
    page: params.page,
    limit: params.limit,
    q: params.q || undefined,
    status: (params.status || undefined) as LetterInStatus | undefined,
    category: (params.category || undefined) as LetterCategory | undefined,
    from: params.from || undefined,
    to: params.to || undefined,
    sort: '-received_date',
  })
  const items = query.data?.data ?? []
  const meta = query.data?.meta
  const hasRange = !!(params.from || params.to)
  const filtered = !!(params.q || params.status || params.category || hasRange)

  const columns: DataColumn<LetterIn>[] = [
    {
      key: 'agenda',
      header: 'No. agenda',
      render: (l) => l.agenda_no,
      className: 'tabular whitespace-nowrap',
    },
    {
      key: 'subject',
      header: 'Perihal',
      render: (l) => (
        <span className="block max-w-md">
          <span className="block font-semibold">{l.subject}</span>
          <span className="block text-muted">{l.sender}</span>
        </span>
      ),
    },
    { key: 'cat', header: 'Kategori', render: (l) => CATEGORY_LABEL[l.category] },
    {
      key: 'recv',
      header: 'Diterima',
      render: (l) => formatDate(l.received_date),
      className: 'whitespace-nowrap',
    },
    { key: 'status', header: 'Status', render: (l) => <LetterStatusBadge status={l.status} /> },
  ]

  return (
    <>
      <PageHeader title="Surat Masuk" description={meta ? `${meta.total} surat` : undefined} />
      <SuratTabs active="masuk" className="mb-4" />
      <MyDispositionsCard />

      <div className="mb-4 space-y-2">
        <div className="flex items-center gap-2">
          <SearchInput
            className="min-w-0 flex-1"
            value={params.q}
            onChange={(q) => setParams({ q })}
            placeholder="Cari perihal atau pengirim"
            label="Cari surat masuk"
          />
          <button
            type="button"
            onClick={() => setRangeOpen(true)}
            aria-label={
              hasRange
                ? `Rentang tanggal: ${params.from ? formatDate(params.from) : '...'} sampai ${params.to ? formatDate(params.to) : '...'}`
                : 'Rentang tanggal'
            }
            className={`relative grid size-11 shrink-0 place-items-center rounded-md border ${hasRange ? 'border-primary bg-primary-soft text-primary' : 'border-border bg-surface text-muted'}`}
          >
            <CalendarRange aria-hidden className="size-5" />
            {hasRange && (
              <span
                aria-hidden
                className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary"
              />
            )}
          </button>
        </div>
        <FilterChips
          label="Filter status"
          options={STATUS_OPTIONS}
          value={params.status}
          onChange={(status) => setParams({ status })}
          allLabel="Semua status"
        />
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
        rowKey={(l) => l.id}
        onRowClick={(l) => navigate(`/surat/masuk/${l.id}`)}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={Inbox}
            title={filtered ? 'Surat tidak ditemukan' : 'Belum ada surat masuk'}
            description={
              filtered
                ? 'Ubah kata kunci atau filter pencarian.'
                : canWrite
                  ? 'Catat surat masuk pertama dengan tombol di bawah.'
                  : 'Surat masuk yang dicatat sekretariat akan tampil di sini.'
            }
          />
        }
        renderCard={(l) => (
          <Card className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-semibold text-muted tabular">{l.agenda_no}</span>
              <LetterStatusBadge status={l.status} />
            </div>
            <p className="line-clamp-2 font-semibold break-words">{l.subject}</p>
            <p className="truncate text-sm text-muted">{l.sender}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span>Diterima {formatDate(l.received_date)}</span>
              <span>{CATEGORY_LABEL[l.category]}</span>
              {l.attachments.length > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Paperclip aria-hidden className="size-3.5" />
                  {l.attachments.length} lampiran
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
          <Button
            size="lg"
            block
            className="md:w-auto"
            onClick={() => navigate('/surat/masuk/baru')}
          >
            <Plus aria-hidden className="size-5" />
            Catat surat masuk
          </Button>
        </StickyActionBar>
      )}
      <DateRangeSheet
        open={rangeOpen}
        onClose={() => setRangeOpen(false)}
        from={params.from}
        to={params.to}
        onApply={(r) => setParams(r)}
      />
    </>
  )
}

function MyDispositionsView() {
  const navigate = useNavigate()
  const [params, setParams] = useListParams({ status: '' })
  const query = useMyDispositions({
    page: params.page,
    limit: params.limit,
    status: (params.status || undefined) as DispositionStatus | undefined,
  })
  const items = query.data?.data ?? []
  const meta = query.data?.meta

  const columns: DataColumn<Disposition>[] = [
    {
      key: 'letter',
      header: 'Surat',
      render: (d) => (
        <span className="block max-w-md font-semibold">{d.letter_subject ?? '-'}</span>
      ),
    },
    { key: 'from', header: 'Dari', render: (d) => d.from_user_name },
    {
      key: 'inst',
      header: 'Instruksi',
      render: (d) => <span className="line-clamp-2">{d.instruction}</span>,
    },
    { key: 'prio', header: 'Prioritas', render: (d) => <PriorityBadge priority={d.priority} /> },
    {
      key: 'status',
      header: 'Status',
      render: (d) => <DispositionStatusBadge status={d.status} />,
    },
  ]

  return (
    <>
      <Link
        to="/surat/masuk"
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center rounded-md px-2 text-sm font-semibold text-primary"
      >
        Semua surat masuk
      </Link>
      <PageHeader
        title="Disposisi untuk saya"
        description={meta ? `${meta.total} disposisi` : undefined}
      />
      <div className="mb-4">
        <FilterChips
          label="Filter status disposisi"
          options={DISPOSITION_OPTIONS}
          value={params.status}
          onChange={(status) => setParams({ status })}
          allLabel="Semua"
        />
      </div>
      <DataList
        items={items}
        columns={columns}
        rowKey={(d) => d.id}
        onRowClick={(d) => navigate(`/surat/masuk/${d.letter_in_id}`)}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={MailOpen}
            title={
              params.status
                ? 'Tidak ada disposisi dengan status ini'
                : 'Belum ada disposisi untuk Anda'
            }
            description="Disposisi dari ketua atau sekretaris akan muncul di sini."
          />
        }
        renderCard={(d) => (
          <Card className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <PriorityBadge priority={d.priority} />
              <DispositionStatusBadge status={d.status} />
            </div>
            <p className="line-clamp-2 font-semibold break-words">
              {d.letter_subject ?? 'Surat masuk'}
            </p>
            <p className="line-clamp-2 text-sm break-words">{d.instruction}</p>
            <p className="text-xs text-muted">
              Dari {d.from_user_name}
              {d.due_date && <> · Tenggat {formatDate(d.due_date)}</>}
            </p>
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
    </>
  )
}

export function Component() {
  const [sp] = useSearchParams()
  return sp.get('tab') === 'disposisi' ? <MyDispositionsView /> : <LettersView />
}
