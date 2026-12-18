import { UserPlus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { rupiah } from '@/components/kas/money'
import { DonaturTabs } from '@/components/donatur/DonaturTabs'
import { DonorCard } from '@/components/donatur/DonorCard'
import { DonorFormSheet } from '@/components/donatur/DonorFormSheet'
import type { DonorListItem } from '@/components/donatur/types'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { DataList } from '@/components/ui/DataList'
import type { DataColumn } from '@/components/ui/DataList'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { SearchInput } from '@/components/ui/SearchInput'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useCan } from '@/hooks/useCan'
import { useDonationsList } from '@/hooks/useDonations'
import { useDonorsList } from '@/hooks/useDonors'
import { useListParams } from '@/hooks/useListParams'

const TOTALS_LIMIT = 100

export function Component() {
  const navigate = useNavigate()
  const canWrite = useCan('donors:write')
  const [params, setParams] = useListParams({})
  const [formOpen, setFormOpen] = useState(false)

  const query = useDonorsList({ page: params.page, limit: params.limit, q: params.q || undefined, sort: 'name' })
  const items = query.data?.data ?? []
  const meta = query.data?.meta

  // Total per donatur dihitung dari donasi diterima; hanya bila seluruh data muat satu halaman (agar tidak keliru).
  const received = useDonationsList({ status: 'received', limit: TOTALS_LIMIT })
  const totals = useMemo(() => {
    if (!received.data || received.data.meta.total > TOTALS_LIMIT) return null
    const m = new Map<string, { sum: number; n: number }>()
    for (const d of received.data.data) {
      if (!d.donor_id) continue
      const cur = m.get(d.donor_id) ?? { sum: 0, n: 0 }
      m.set(d.donor_id, { sum: cur.sum + d.amount, n: cur.n + 1 })
    }
    return m
  }, [received.data])
  const totalOf = (d: DonorListItem) => (totals ? (totals.get(d.id) ?? { sum: 0, n: 0 }) : undefined)

  const columns: DataColumn<DonorListItem>[] = [
    {
      key: 'name',
      header: 'Donatur',
      render: (d) => (
        <span className="flex items-center gap-2">
          <span className="font-semibold">{d.name}</span>
          {d.is_anonymous && <Badge tone="gold">Hamba Allah</Badge>}
        </span>
      ),
    },
    { key: 'phone', header: 'Telepon', render: (d) => d.phone || '-', className: 'tabular' },
    { key: 'email', header: 'Email', render: (d) => d.email || '-' },
    { key: 'count', header: 'Donasi', render: (d) => totalOf(d)?.n ?? '-', className: 'text-right tabular' },
    { key: 'total', header: 'Total donasi', render: (d) => (totals ? rupiah(totalOf(d)?.sum ?? 0) : '-'), className: 'text-right tabular' },
  ]

  return (
    <>
      <PageHeader title="Donatur" description={meta ? `${meta.total} donatur` : 'Daftar donatur masjid'} />
      <DonaturTabs active="donatur" className="mb-4" />
      <SearchInput
        className="mb-4"
        value={params.q}
        onChange={(q) => setParams({ q })}
        placeholder="Cari nama atau telepon"
        label="Cari donatur"
      />

      <DataList
        items={items}
        columns={columns}
        rowKey={(d) => d.id}
        onRowClick={(d) => navigate(`/donatur/${d.id}`)}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={Users}
            title={params.q ? 'Donatur tidak ditemukan' : 'Belum ada donatur'}
            description={
              params.q
                ? 'Coba kata kunci lain.'
                : canWrite
                  ? 'Tambahkan donatur pertama untuk mencatat donasi dan menerbitkan kwitansi.'
                  : 'Belum ada donatur yang tercatat.'
            }
          />
        }
        renderCard={(d) => <DonorCard donor={d} total={totalOf(d)?.sum} count={totalOf(d)?.n} />}
      />

      {meta && <Pagination page={meta.page} limit={meta.limit} total={meta.total} onPageChange={(page) => setParams({ page })} />}

      {canWrite && (
        <StickyActionBar>
          <Button size="lg" block className="md:w-auto" onClick={() => setFormOpen(true)}>
            <UserPlus aria-hidden className="size-5" />
            Tambah donatur
          </Button>
        </StickyActionBar>
      )}

      <DonorFormSheet open={formOpen} onClose={() => setFormOpen(false)} onCreated={(id) => navigate(`/donatur/${id}`)} />
    </>
  )
}
