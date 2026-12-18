import { Check, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { FormField } from '@/components/form'
import { Avatar } from '@/components/ui/Avatar'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DateInput } from '@/components/ui/DateInput'
import { SearchInput } from '@/components/ui/SearchInput'
import { Skeleton } from '@/components/ui/Skeleton'
import { useMembersList } from '@/hooks/useMembers'
import { useCreateAssignment, useDeleteAssignment } from '@/hooks/usePositions'
import type { Position } from './types'
import type { PositionHolder } from './types'
import { cn } from '@/lib/cn'
import { formatDate } from '@/lib/format'
import { todayISO } from './memberSchema'

/** Tugaskan anggota ke jabatan (cari anggota -> tanggal mulai) dan cabut pemegang yang ada. */
export function PositionAssignSheet({
  open,
  onClose,
  position,
}: {
  open: boolean
  onClose: () => void
  position: Position | null
}) {
  const [q, setQ] = useState('')
  const [memberId, setMemberId] = useState<string | null>(null)
  const [start, setStart] = useState(todayISO())
  const [removing, setRemoving] = useState<PositionHolder | null>(null)
  const members = useMembersList(open ? { q: q || undefined, limit: 8, status: 'active', sort: 'full_name' } : undefined)
  const create = useCreateAssignment()
  const remove = useDeleteAssignment()
  const list = members.data?.data ?? []

  const close = () => {
    setQ('')
    setMemberId(null)
    setStart(todayISO())
    onClose()
  }

  return (
    <>
      <BottomSheet
        open={open && !removing}
        onClose={close}
        title="Pemegang jabatan"
        description={position?.title}
        footer={
          <>
            <Button
              size="lg"
              disabled={!memberId || !start}
              loading={create.isPending}
              onClick={async () => {
                if (!position || !memberId) return
                await create.mutateAsync({
                  id: position.id,
                  data: { member_id: memberId, start_date: start },
                })
                close()
              }}
            >
              Tetapkan
            </Button>
            <Button variant="secondary" size="lg" onClick={close} disabled={create.isPending}>
              Tutup
            </Button>
          </>
        }
      >
        <div className="space-y-4 pb-2">
          {position && position.holders.length > 0 && (
            <section aria-label="Pemegang saat ini">
              <h3 className="mb-2 text-sm font-semibold">Pemegang saat ini</h3>
              <ul className="divide-y divide-border rounded-md border border-border">
                {position.holders.map((h) => (
                  <li key={h.assignment_id} className="flex items-center gap-3 px-3 py-2">
                    <Avatar name={h.full_name} src={h.photo_url} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{h.full_name}</p>
                      <p className="text-xs text-muted">sejak {formatDate(h.start_date)}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Cabut ${h.full_name} dari jabatan`}
                      onClick={() => setRemoving(h)}
                      className="grid size-11 place-items-center rounded-full text-danger-text hover:bg-danger-soft"
                    >
                      <Trash2 aria-hidden className="size-5" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Tambah pemegang" className="space-y-3">
            <h3 className="text-sm font-semibold">Tugaskan anggota</h3>
            <SearchInput value={q} onChange={setQ} placeholder="Cari nama anggota" label="Cari anggota" />
            {members.isLoading ? (
              <div className="space-y-2" aria-busy="true">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : list.length === 0 ? (
              <p className="py-2 text-sm text-muted">Anggota aktif tidak ditemukan.</p>
            ) : (
              <ul className="space-y-1" role="listbox" aria-label="Hasil pencarian anggota">
                {list.map((m) => {
                  const selected = memberId === m.id
                  return (
                    <li key={m.id} role="option" aria-selected={selected}>
                      <button
                        type="button"
                        onClick={() => setMemberId(selected ? null : m.id)}
                        className={cn(
                          'flex min-h-14 w-full items-center gap-3 rounded-md border px-3 text-left transition-colors',
                          selected ? 'border-primary bg-primary-soft' : 'border-border hover:bg-primary-soft',
                        )}
                      >
                        <Avatar name={m.full_name} src={m.photo_url} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-base font-semibold">{m.full_name}</span>
                        {selected && <Check aria-hidden className="size-5 text-primary" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            <FormField label="Tanggal mulai menjabat" required>
              <DateInput value={start} onChange={(e) => setStart(e.target.value)} />
            </FormField>
          </section>
        </div>
      </BottomSheet>

      <ConfirmDialog
        open={!!removing}
        title="Cabut dari jabatan?"
        description={`${removing?.full_name ?? ''} tidak lagi menjadi pemegang jabatan ${position?.title ?? ''}. Data anggota tetap ada.`}
        confirmLabel="Ya, cabut"
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return
          await remove.mutateAsync({ id: removing.assignment_id })
          setRemoving(null)
          close()
        }}
      />
    </>
  )
}
