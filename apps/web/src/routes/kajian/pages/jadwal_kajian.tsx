import { CalendarRange, GraduationCap, Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { dateOf, dayLabel, timeOf, todayIn } from '@/components/jadwal/datetime'
import { JadwalTabs } from '@/components/jadwal/JadwalTabs'
import { KajianCard } from '@/components/kajian/KajianCard'
import { KajianFormSheet } from '@/components/kajian/KajianFormSheet'
import { KajianRangeSheet } from '@/components/kajian/KajianRangeSheet'
import { KAJIAN_STATUS_LABEL, KAJIAN_STATUS_OPTIONS, KAJIAN_STATUS_TONE } from '@/components/kajian/labels'
import type { KajianListItem, KajianStatus } from '@/components/kajian/types'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { DataList } from '@/components/ui/DataList'
import type { DataColumn } from '@/components/ui/DataList'
import { EmptyState } from '@/components/ui/EmptyState'
import { FilterChips } from '@/components/ui/FilterChips'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { SearchInput } from '@/components/ui/SearchInput'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useCan } from '@/hooks/useCan'
import { useKajianList } from '@/hooks/useKajian'
import { useListParams } from '@/hooks/useListParams'
import { useOrganization } from '@/hooks/useOrganization'

export function Component() {
  const navigate = useNavigate()
  const { timezone } = useOrganization()
  const canWrite = useCan('kajian:write')
  const [params, setParams] = useListParams({ status: '', from: '', to: '' })
  const [formOpen, setFormOpen] = useState(false)
  const [rangeOpen, setRangeOpen] = useState(false)

  const query = useKajianList({
    page: params.page,
    limit: params.limit,
    q: params.q || undefined,
    status: (params.status || undefined) as KajianStatus | undefined,
    from: params.from || undefined,
    to: params.to || undefined,
    sort: '-starts_at',
  })
  const items = query.data?.data ?? []
  const meta = query.data?.meta
  const hasRange = !!(params.from || params.to)
  const filtered = !!(params.q || params.status || hasRange)

  const columns: DataColumn<KajianListItem>[] = [
    { key: 'title', header: 'Kajian', render: (k) => <span className="font-semibold">{k.title}</span> },
    { key: 'speaker', header: 'Pemateri', render: (k) => k.speaker_name },
    {
      key: 'when',
      header: 'Waktu',
      render: (k) => `${dayLabel(dateOf(k.starts_at, timezone), false)}, ${timeOf(k.starts_at, timezone)}`,
      className: 'tabular',
    },
    { key: 'loc', header: 'Lokasi', render: (k) => k.location || '-' },
    { key: 'att', header: 'Hadir', render: (k) => (k.attendance_count === null ? '-' : k.attendance_count), className: 'text-right tabular' },
    {
      key: 'status',
      header: 'Status',
      render: (k) => <Badge tone={KAJIAN_STATUS_TONE[k.status]}>{KAJIAN_STATUS_LABEL[k.status]}</Badge>,
    },
  ]

  return (
    <>
      <PageHeader
        title="Kajian"
        description={meta ? `${meta.total} kajian` : 'Jadwal imam & khatib, kajian'}
        actions={
          <Button variant={hasRange ? 'primary' : 'secondary'} onClick={() => setRangeOpen(true)}>
            <CalendarRange aria-hidden className="size-5" />
            {hasRange ? 'Rentang aktif' : 'Rentang'}
          </Button>
        }
      />
      <JadwalTabs active="kajian" className="mb-4" />

      <div className="mb-4 space-y-2">
        <SearchInput
          value={params.q}
          onChange={(q) => setParams({ q })}
          placeholder="Cari judul atau pemateri"
          label="Cari kajian"
        />
        <FilterChips
          label="Filter status"
          options={KAJIAN_STATUS_OPTIONS}
          value={params.status}
          onChange={(status) => setParams({ status })}
          allLabel="Semua status"
        />
      </div>

      <DataList
        items={items}
        columns={columns}
        rowKey={(k) => k.id}
        onRowClick={(k) => navigate(`/jadwal/kajian/${k.id}`)}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={GraduationCap}
            title={filtered ? 'Kajian tidak ditemukan' : 'Belum ada kajian'}
            description={
              filtered
                ? 'Ubah kata kunci, status, atau rentang tanggal.'
                : canWrite
                  ? 'Tambahkan kajian pertama agar jamaah tahu jadwalnya.'
                  : 'Jadwal kajian belum diumumkan pengurus.'
            }
          />
        }
        renderCard={(k) => <KajianCard kajian={k} timeZone={timezone} />}
      />

      {meta && (
        <Pagination page={meta.page} limit={meta.limit} total={meta.total} onPageChange={(page) => setParams({ page })} />
      )}

      {canWrite && (
        <StickyActionBar>
          <Button size="lg" block className="md:w-auto" onClick={() => setFormOpen(true)}>
            <Plus aria-hidden className="size-5" />
            Tambah kajian
          </Button>
        </StickyActionBar>
      )}

      <KajianFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        defaultDate={todayIn(timezone)}
        timeZone={timezone}
        onCreated={(id) => navigate(`/jadwal/kajian/${id}`)}
      />
      <KajianRangeSheet
        open={rangeOpen}
        onClose={() => setRangeOpen(false)}
        from={params.from}
        to={params.to}
        onApply={(r) => setParams(r)}
      />
    </>
  )
}
