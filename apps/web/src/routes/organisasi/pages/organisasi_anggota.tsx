import { FileUp, Plus, Users } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { MemberFormSheet } from '@/components/organisasi/MemberFormSheet'
import { MemberImportSheet } from '@/components/organisasi/MemberImportSheet'
import { GENDER_LABEL, STATUS_LABEL } from '@/components/organisasi/memberSchema'
import { useIsLimitedMember } from '@/components/organisasi/useMemberView'
import { Avatar } from '@/components/ui/Avatar'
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
import { useListParams } from '@/hooks/useListParams'
import { useMembersList } from '@/hooks/useMembers'
import type { Member } from '@/components/organisasi/types'
import type { Gender } from '@/components/organisasi/types'
import type { MemberStatus } from '@/components/organisasi/types'

const STATUS_OPTIONS = [
  { value: 'active', label: 'Aktif' },
  { value: 'inactive', label: 'Nonaktif' },
]
const GENDER_OPTIONS = [
  { value: 'L', label: 'Laki-laki' },
  { value: 'P', label: 'Perempuan' },
]

const positionsText = (m: Member) => m.positions.map((p) => p.title).join(', ')

export function Component() {
  const navigate = useNavigate()
  const canWrite = useCan('members:write')
  const canImport = useCan('members:import')
  const limited = useIsLimitedMember()
  const [params, setParams] = useListParams({ status: '', gender: '' })
  const [formOpen, setFormOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const query = useMembersList({
    page: params.page,
    limit: params.limit,
    q: params.q || undefined,
    status: (params.status || undefined) as MemberStatus | undefined,
    gender: (params.gender || undefined) as Gender | undefined,
    sort: 'full_name',
  })
  const items = query.data?.data ?? []
  const meta = query.data?.meta
  const filtered = !!(params.q || params.status || params.gender)

  const columns: DataColumn<Member>[] = [
    {
      key: 'name',
      header: 'Nama',
      render: (m) => (
        <span className="flex items-center gap-3">
          <Avatar name={m.full_name} src={m.photo_url} size="sm" />
          <span className="font-semibold">{m.full_name}</span>
        </span>
      ),
    },
    ...(limited
      ? []
      : ([
          { key: 'no', header: 'No. anggota', render: (m) => m.member_no || '-', className: 'tabular' },
        ] as DataColumn<Member>[])),
    { key: 'pos', header: 'Jabatan', render: (m) => positionsText(m) || '-' },
    ...(limited
      ? []
      : ([
          { key: 'phone', header: 'Telepon', render: (m) => m.phone || '-', className: 'tabular' },
          {
            key: 'status',
            header: 'Status',
            render: (m) => (
              <Badge tone={m.status === 'inactive' ? 'neutral' : 'success'}>
                {STATUS_LABEL[m.status ?? 'active']}
              </Badge>
            ),
          },
        ] as DataColumn<Member>[])),
  ]

  return (
    <>
      <PageHeader
        title="Anggota"
        description={meta ? `${meta.total} anggota` : undefined}
        actions={
          canImport ? (
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <FileUp aria-hidden className="size-5" />
              Impor CSV
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4 space-y-2">
        <SearchInput
          value={params.q}
          onChange={(q) => setParams({ q })}
          placeholder="Cari nama atau nomor anggota"
          label="Cari anggota"
        />
        {!limited && (
          <>
            <FilterChips
              label="Filter status"
              options={STATUS_OPTIONS}
              value={params.status}
              onChange={(status) => setParams({ status })}
              allLabel="Semua status"
            />
            <FilterChips
              label="Filter jenis kelamin"
              options={GENDER_OPTIONS}
              value={params.gender}
              onChange={(gender) => setParams({ gender })}
              allLabel="Semua"
            />
          </>
        )}
      </div>

      <DataList
        items={items}
        columns={columns}
        rowKey={(m) => m.id}
        onRowClick={(m) => navigate(`/organisasi/anggota/${m.id}`)}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={Users}
            title={filtered ? 'Anggota tidak ditemukan' : 'Belum ada anggota'}
            description={
              filtered
                ? 'Ubah kata kunci atau filter pencarian.'
                : canWrite
                  ? 'Tambahkan anggota pertama atau impor dari berkas CSV.'
                  : 'Data anggota belum tersedia.'
            }
          />
        }
        renderCard={(m) => (
          <Card className="flex items-center gap-3">
            <Avatar name={m.full_name} src={m.photo_url} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{m.full_name}</p>
              <p className="truncate text-sm text-muted">{positionsText(m) || 'Anggota'}</p>
              {!limited && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge tone={m.status === 'inactive' ? 'neutral' : 'success'}>
                    {STATUS_LABEL[m.status ?? 'active']}
                  </Badge>
                  {m.gender === 'L' || m.gender === 'P' ? (
                    <span className="text-xs text-muted">{GENDER_LABEL[m.gender]}</span>
                  ) : null}
                </div>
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
          <Button size="lg" block className="md:w-auto" onClick={() => setFormOpen(true)}>
            <Plus aria-hidden className="size-5" />
            Tambah anggota
          </Button>
        </StickyActionBar>
      )}
      {canWrite && (
        <MemberFormSheet
          open={formOpen}
          onClose={() => setFormOpen(false)}
          onSaved={(m) => navigate(`/organisasi/anggota/${m.id}`)}
        />
      )}
      {canImport && <MemberImportSheet open={importOpen} onClose={() => setImportOpen(false)} />}
    </>
  )
}
