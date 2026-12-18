import { History, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { AuditDetailSheet, AuditFilterSheet } from '@/components/dokumen/AuditSheets'
import { AuditActionBadge } from '@/components/dokumen/DocumentBadges'
import { entityLabel } from '@/components/dokumen/labels'
import type { AuditAction, AuditLog } from '@/components/dokumen/types'
import { Card } from '@/components/ui/Card'
import { DataList } from '@/components/ui/DataList'
import type { DataColumn } from '@/components/ui/DataList'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { SearchInput } from '@/components/ui/SearchInput'
import { useAuditLogs } from '@/hooks/useAuditLogs'
import { useListParams } from '@/hooks/useListParams'
import { formatDateTime } from '@/lib/format'

export function Component() {
  const [params, setParams] = useListParams({ entity_type: '', action: '', from: '', to: '' })
  const [filterOpen, setFilterOpen] = useState(false)
  const [detail, setDetail] = useState<AuditLog | null>(null)

  const query = useAuditLogs({
    page: params.page,
    limit: params.limit,
    q: params.q || undefined,
    entity_type: params.entity_type || undefined,
    action: (params.action || undefined) as AuditAction | undefined,
    from: params.from || undefined,
    to: params.to || undefined,
    sort: '-created_at',
  })
  const items = query.data?.data ?? []
  const meta = query.data?.meta
  const activeFilters = [params.entity_type, params.action, params.from, params.to].filter(Boolean).length
  const filtered = !!params.q || activeFilters > 0

  const columns: DataColumn<AuditLog>[] = [
    {
      key: 'time',
      header: 'Waktu',
      render: (l) => formatDateTime(l.created_at),
      className: 'whitespace-nowrap tabular',
    },
    { key: 'actor', header: 'Pelaku', render: (l) => l.actor_name },
    { key: 'action', header: 'Aksi', render: (l) => <AuditActionBadge action={l.action} /> },
    { key: 'entity', header: 'Jenis data', render: (l) => entityLabel(l.entity_type) },
    {
      key: 'summary',
      header: 'Ringkasan',
      render: (l) => <span className="block max-w-md break-words">{l.summary}</span>,
    },
  ]

  return (
    <>
      <PageHeader title="Jejak audit" description={meta ? `${meta.total} aktivitas tercatat` : undefined} />
      <div className="mb-4 flex items-center gap-2">
        <SearchInput
          className="min-w-0 flex-1"
          value={params.q}
          onChange={(q) => setParams({ q })}
          placeholder="Cari ringkasan aktivitas"
          label="Cari aktivitas"
        />
        <button
          type="button"
          onClick={() => setFilterOpen(true)}
          aria-label={activeFilters > 0 ? `Filter, ${activeFilters} aktif` : 'Filter'}
          className={`relative grid size-11 shrink-0 place-items-center rounded-md border ${activeFilters > 0 ? 'border-primary bg-primary-soft text-primary' : 'border-border bg-surface text-muted'}`}
        >
          <SlidersHorizontal aria-hidden className="size-5" />
          {activeFilters > 0 && (
            <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary" />
          )}
        </button>
      </div>

      <DataList
        items={items}
        columns={columns}
        rowKey={(l) => l.id}
        onRowClick={setDetail}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={History}
            title={filtered ? 'Aktivitas tidak ditemukan' : 'Belum ada aktivitas tercatat'}
            description={filtered ? 'Ubah kata kunci atau filter.' : 'Setiap perubahan data akan tercatat di sini.'}
          />
        }
        renderCard={(l) => (
          <Card className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-semibold text-muted">{entityLabel(l.entity_type)}</span>
              <AuditActionBadge action={l.action} />
            </div>
            <p className="line-clamp-2 font-semibold break-words">{l.summary}</p>
            <p className="text-xs text-muted">
              {l.actor_name} · {formatDateTime(l.created_at)}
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

      <AuditFilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={{ entity_type: params.entity_type, action: params.action, from: params.from, to: params.to }}
        onApply={(v) => setParams(v)}
      />
      <AuditDetailSheet log={detail} onClose={() => setDetail(null)} />
    </>
  )
}
