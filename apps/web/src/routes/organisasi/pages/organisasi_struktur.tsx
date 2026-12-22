import { Network, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { OrgTree } from '@/components/organisasi/OrgTree'
import { PositionActionsSheet } from '@/components/organisasi/PositionActionsSheet'
import type { PositionAction } from '@/components/organisasi/PositionActionsSheet'
import { PositionAssignSheet } from '@/components/organisasi/PositionAssignSheet'
import { PositionFormSheet } from '@/components/organisasi/PositionFormSheet'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { FormField } from '@/components/form'
import { PageHeader } from '@/components/ui/PageHeader'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useCan } from '@/hooks/useCan'
import { useOrgChart } from '@/hooks/useOrgChart'
import { usePeriods } from '@/hooks/usePeriods'
import { useDeletePosition, useUpdatePosition } from '@/hooks/usePositions'
import type { Position } from '@/components/organisasi/types'
import { formatDate } from '@/lib/format'
import { groupPositions } from '@/lib/groupPositions'

/** Cari jabatan beserta daftar saudaranya di dalam pohon satu kelompok (sudah urut). */
function locate(tree: Position[], id: string): { node: Position; siblings: Position[] } | null {
  for (const n of tree) {
    if (n.id === id) return { node: n, siblings: tree }
    const found = locate(n.children ?? [], id)
    if (found) return found
  }
  return null
}

/** Urutan jabatan baru: sesudah yang terbesar di seluruh pohon, jadi paling akhir di kelompok mana pun. */
function nextSortOrder(tree: Position[]): number {
  return tree.reduce((max, p) => Math.max(max, p.sort_order + 1, nextSortOrder(p.children ?? [])), 0)
}

type Sheet =
  | { kind: 'actions'; id: string }
  | { kind: 'assign'; id: string }
  | { kind: 'form'; parent: Position | null; edit?: Position; nextOrder: number }
  | { kind: 'delete'; id: string }
  | null

export function Component() {
  const canManage = useCan('structure:write')
  const [params, setParams] = useSearchParams()
  const periodParam = params.get('periode') ?? ''
  const periods = usePeriods({ limit: 100, sort: '-start_date' })
  const chart = useOrgChart(periodParam || undefined)
  const update = useUpdatePosition()
  const remove = useDeletePosition()
  const [sheet, setSheet] = useState<Sheet>(null)

  const data = chart.data?.data
  const tree = data?.positions ?? []
  const periodList = periods.data?.data ?? []
  const selected = periodParam || data?.period.id || ''

  // saudara = sesama kelompok seperti yang tampil di bagan, bukan sekadar sesama parent_id
  const id = sheet && 'id' in sheet ? sheet.id : null
  const current = id
    ? (Object.values(groupPositions(tree))
        .map((group) => locate(group, id))
        .find((found) => found) ?? null)
    : null

  const move = async (dir: -1 | 1) => {
    if (!current) return
    const { siblings, node } = current
    const i = siblings.findIndex((s) => s.id === node.id)
    const j = i + dir
    if (j < 0 || j >= siblings.length) return
    const next = [...siblings]
    ;[next[i], next[j]] = [next[j], next[i]]
    setSheet(null)
    for (const [idx, p] of next.entries()) {
      if (p.sort_order !== idx) await update.mutateAsync({ id: p.id, data: { sort_order: idx } })
    }
  }

  const onAction = (a: PositionAction) => {
    if (!current) return
    const { node } = current
    if (a === 'assign') setSheet({ kind: 'assign', id: node.id })
    else if (a === 'add-child')
      setSheet({ kind: 'form', parent: node, nextOrder: nextSortOrder(tree) })
    else if (a === 'edit') setSheet({ kind: 'form', parent: null, edit: node, nextOrder: 0 })
    else if (a === 'delete') setSheet({ kind: 'delete', id: node.id })
    else if (a === 'up') void move(-1)
    else if (a === 'down') void move(1)
  }

  const actionsIndex = current ? current.siblings.findIndex((s) => s.id === current.node.id) : 0

  return (
    <>
      <PageHeader
        title="Struktur"
        description="Bagan jabatan dan pemegangnya"
      />

      <FormField label="Periode kepengurusan" className="mb-4 max-w-md">
        <Select
          value={selected}
          disabled={periods.isLoading}
          onChange={(e) => setParams(e.target.value ? { periode: e.target.value } : {}, { replace: true })}
        >
          {periodList.length === 0 && <option value="">Belum ada periode</option>}
          {periodList.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.is_active ? ' (aktif)' : ''}
            </option>
          ))}
        </Select>
      </FormField>

      {data && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
          {data.period.is_active && <Badge tone="success">Aktif</Badge>}
          {formatDate(data.period.start_date)} - {formatDate(data.period.end_date)}
        </p>
      )}

      {chart.isLoading ? (
        <div aria-busy="true" aria-label="Memuat bagan" className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="ml-6 h-24 w-[calc(100%-1.5rem)]" />
          <Skeleton className="ml-6 h-24 w-[calc(100%-1.5rem)]" />
        </div>
      ) : chart.error ? (
        periodList.length === 0 && !periods.isLoading ? (
          <EmptyState
            icon={Network}
            title="Belum ada periode"
            description="Buat periode kepengurusan terlebih dahulu sebelum menyusun struktur."
            action={
              <Link to="/organisasi/periode" className="font-semibold text-primary underline">
                Buka halaman Periode
              </Link>
            }
          />
        ) : (
          <ErrorState error={chart.error} title="Bagan tidak dapat dimuat" onRetry={() => void chart.refetch()} />
        )
      ) : tree.length === 0 ? (
        <EmptyState
          icon={Network}
          title="Belum ada jabatan"
          description={
            canManage
              ? 'Tambahkan jabatan pertama, misalnya Ketua, lalu tugaskan anggota.'
              : 'Struktur untuk periode ini belum disusun.'
          }
        />
      ) : (
        <OrgTree
          positions={tree}
          onManage={canManage ? (p) => setSheet({ kind: 'actions', id: p.id }) : undefined}
        />
      )}

      {canManage && data && (
        <>
          <StickyActionBar>
            <Button
              size="lg"
              block
              className="md:w-auto"
              onClick={() => setSheet({ kind: 'form', parent: null, nextOrder: nextSortOrder(tree) })}
            >
              <Plus aria-hidden className="size-5" />
              Tambah jabatan
            </Button>
          </StickyActionBar>

          <PositionActionsSheet
            position={sheet?.kind === 'actions' ? (current?.node ?? null) : null}
            isFirst={actionsIndex <= 0}
            isLast={!current || actionsIndex >= current.siblings.length - 1}
            onClose={() => setSheet(null)}
            onAction={onAction}
          />
          {sheet?.kind === 'assign' && (
            <PositionAssignSheet open position={current?.node ?? null} onClose={() => setSheet(null)} />
          )}
          <PositionFormSheet
            open={sheet?.kind === 'form'}
            onClose={() => setSheet(null)}
            periodId={data.period.id}
            parent={sheet?.kind === 'form' ? sheet.parent : null}
            position={sheet?.kind === 'form' ? sheet.edit : undefined}
            nextOrder={sheet?.kind === 'form' ? sheet.nextOrder : 0}
          />
          <ConfirmDialog
            open={sheet?.kind === 'delete'}
            title="Hapus jabatan?"
            description={`Jabatan ${current?.node.title ?? ''} dan penetapan pemegangnya akan dihapus. Jabatan yang masih memiliki jabatan di bawahnya tidak dapat dihapus.`}
            confirmLabel="Ya, hapus"
            loading={remove.isPending}
            onCancel={() => setSheet(null)}
            onConfirm={async () => {
              if (!current) return
              await remove.mutateAsync({ id: current.node.id })
              setSheet(null)
            }}
          />
        </>
      )}
    </>
  )
}
