import { CalendarRange, CircleCheck, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { PeriodFormSheet } from '@/components/organisasi/PeriodFormSheet'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DataList } from '@/components/ui/DataList'
import type { DataColumn } from '@/components/ui/DataList'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useCan } from '@/hooks/useCan'
import { useListParams } from '@/hooks/useListParams'
import { useActivatePeriod, useDeletePeriod, usePeriods } from '@/hooks/usePeriods'
import type { Period } from '@/components/organisasi/types'
import { formatDate } from '@/lib/format'

type Confirm = { kind: 'activate' | 'delete'; period: Period } | null

export function Component() {
  const canWrite = useCan('structure:write')
  const [params, setParams] = useListParams({ sort: '-start_date' })
  const query = usePeriods({ page: params.page, limit: params.limit, sort: params.sort })
  const activate = useActivatePeriod()
  const remove = useDeletePeriod()
  const [form, setForm] = useState<{ open: boolean; period?: Period }>({ open: false })
  const [confirm, setConfirm] = useState<Confirm>(null)
  const items = query.data?.data ?? []
  const meta = query.data?.meta

  const actions = (p: Period) =>
    canWrite ? (
      <div className="flex flex-wrap items-center gap-2">
        {!p.is_active && (
          <Button
            variant="secondary"
            onClick={(e) => {
              e.stopPropagation()
              setConfirm({ kind: 'activate', period: p })
            }}
          >
            <CircleCheck aria-hidden className="size-5" />
            Jadikan aktif
          </Button>
        )}
        <Button
          variant="ghost"
          aria-label={`Ubah ${p.name}`}
          onClick={(e) => {
            e.stopPropagation()
            setForm({ open: true, period: p })
          }}
        >
          <Pencil aria-hidden className="size-5" />
          Ubah
        </Button>
        {!p.is_active && (
          <Button
            variant="ghost"
            aria-label={`Hapus ${p.name}`}
            className="text-danger-text"
            onClick={(e) => {
              e.stopPropagation()
              setConfirm({ kind: 'delete', period: p })
            }}
          >
            <Trash2 aria-hidden className="size-5" />
          </Button>
        )}
      </div>
    ) : null

  const columns: DataColumn<Period>[] = [
    { key: 'name', header: 'Periode', render: (p) => <span className="font-semibold">{p.name}</span> },
    {
      key: 'range',
      header: 'Masa kepengurusan',
      render: (p) => `${formatDate(p.start_date)} - ${formatDate(p.end_date)}`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => (p.is_active ? <Badge tone="success">Aktif</Badge> : <Badge>Tidak aktif</Badge>),
    },
    ...(canWrite
      ? ([{ key: 'act', header: 'Aksi', render: actions, className: 'text-right' }] as DataColumn<Period>[])
      : []),
  ]

  return (
    <>
      <PageHeader title="Periode" description="Masa kepengurusan organisasi" />
      <DataList
        items={items}
        columns={columns}
        rowKey={(p) => p.id}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={CalendarRange}
            title="Belum ada periode"
            description={
              canWrite
                ? 'Buat periode kepengurusan pertama untuk menyusun struktur.'
                : 'Periode kepengurusan belum tersedia.'
            }
          />
        }
        renderCard={(p) => (
          <Card className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{p.name}</p>
                <p className="text-sm text-muted">
                  {formatDate(p.start_date)} - {formatDate(p.end_date)}
                </p>
              </div>
              {p.is_active ? <Badge tone="success">Aktif</Badge> : <Badge>Tidak aktif</Badge>}
            </div>
            {actions(p)}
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
        <>
          <StickyActionBar>
            <Button size="lg" block className="md:w-auto" onClick={() => setForm({ open: true })}>
              <Plus aria-hidden className="size-5" />
              Tambah periode
            </Button>
          </StickyActionBar>
          <PeriodFormSheet
            open={form.open}
            period={form.period}
            onClose={() => setForm({ open: false, period: form.period })}
          />
          <ConfirmDialog
            open={confirm?.kind === 'activate'}
            tone="primary"
            title="Jadikan periode aktif?"
            description={`${confirm?.period.name ?? ''} akan menjadi periode aktif dan periode yang sekarang aktif menjadi tidak aktif. Struktur yang tampil di website publik mengikuti periode aktif.`}
            confirmLabel="Ya, jadikan aktif"
            loading={activate.isPending}
            onCancel={() => setConfirm(null)}
            onConfirm={async () => {
              if (!confirm) return
              await activate.mutateAsync({ id: confirm.period.id })
              setConfirm(null)
            }}
          />
          <ConfirmDialog
            open={confirm?.kind === 'delete'}
            title="Hapus periode?"
            description={`${confirm?.period.name ?? ''} akan dihapus. Periode yang masih memiliki jabatan tidak dapat dihapus. Tindakan ini tidak dapat dibatalkan.`}
            confirmLabel="Ya, hapus"
            loading={remove.isPending}
            onCancel={() => setConfirm(null)}
            onConfirm={async () => {
              if (!confirm) return
              await remove.mutateAsync({ id: confirm.period.id })
              setConfirm(null)
            }}
          />
        </>
      )}
    </>
  )
}
